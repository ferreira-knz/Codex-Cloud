import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const ids = { owner: '00000000-0000-0000-0000-000000000001', manager: '00000000-0000-0000-0000-000000000002', outsider: '00000000-0000-0000-0000-000000000003' };
async function fixture() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, invited_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean DEFAULT false);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    GRANT ALL ON storage.objects TO anon, authenticated, service_role;`);
  await db.exec(await readFile(new URL('../db/schemas.sql', import.meta.url), 'utf8'));
  for (const [name, id] of Object.entries(ids)) {
    await db.query(`INSERT INTO auth.users(id,email,invited_at,raw_user_meta_data) VALUES ($1,$2,$3,$4)`, [id, `${name}@example.com`, name === 'outsider' ? null : new Date(), {full_name:name,role:'owner'}]);
  }
  await db.query(`UPDATE public.profiles SET role='owner' WHERE id=$1`, [ids.owner]);
  return db;
}
async function as(db, role, id, sql) {
  await db.exec(`SET ROLE ${role}`);
  await db.query(`SELECT set_config('request.jwt.claim.sub',$1,false)`, [id ?? '']);
  try { return await db.query(sql); } finally { await db.exec('RESET ROLE'); }
}
test('foundation integration', async t => {
  const db = await fixture();
  try {
    await t.test('13 public tables have RLS', async()=>{
      const {rows} = await db.query(`SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`);
      assert.equal(rows.length,13); assert.ok(rows.every(r=>r.relrowsecurity));
    });
    await t.test('invites only, metadata cannot grant ownership', async()=>{
      assert.equal((await db.query('SELECT * FROM profiles')).rows.length,2);
      assert.equal((await db.query(`SELECT role FROM profiles WHERE id=$1`,[ids.manager])).rows[0].role,'manager');
      await db.query(`UPDATE auth.users SET invited_at=now() WHERE id=$1`,[ids.outsider]);
      assert.equal((await db.query(`SELECT role FROM profiles WHERE id=$1`,[ids.outsider])).rows[0].role,'manager');
      await db.query(`DELETE FROM profiles WHERE id=$1`,[ids.outsider]);
      await db.query(`UPDATE auth.users SET invited_at=now() WHERE id=$1`,[ids.outsider]);
      assert.equal((await db.query(`SELECT * FROM profiles WHERE id=$1`,[ids.outsider])).rows.length,0);
    });
    await t.test('RLS blocks anonymous and unprovisioned identities', async()=>{
      for(const [role,id] of [['anon',null],['authenticated',ids.outsider]]) {
        assert.equal((await as(db,role,id,'SELECT * FROM app_settings')).rows.length,0);
      }
    });
    await t.test('manager can edit details but cannot promote', async()=>{
      await as(db,'authenticated',ids.manager,`UPDATE profiles SET full_name='Gestor', telegram_chat_id=123 WHERE id='${ids.manager}'`);
      await assert.rejects(as(db,'authenticated',ids.manager,`UPDATE profiles SET role='owner' WHERE id='${ids.manager}'`));
      await as(db,'authenticated',ids.owner,`UPDATE profiles SET role='owner' WHERE id='${ids.manager}'`);
      await db.query(`UPDATE profiles SET role='manager' WHERE id=$1`,[ids.manager]);
    });
    await t.test('history records inserts and actual changes only',async()=>{
      const {rows:[batch]}=await db.query(`INSERT INTO photo_batches(telegram_chat_id) VALUES(1) RETURNING id`);
      await db.query(`UPDATE photo_batches SET status='downloaded' WHERE id=$1`,[batch.id]);
      await db.query(`UPDATE photo_batches SET status='downloaded' WHERE id=$1`,[batch.id]);
      const {rows}=await db.query(`SELECT from_status,to_status,actor FROM stage_history WHERE batch_id=$1 ORDER BY created_at`,[batch.id]);
      assert.equal(rows.length,2); assert.equal(rows[0].from_status,null); assert.equal(rows[1].from_status,'received');
      await assert.rejects(as(db,'authenticated',ids.manager,`UPDATE photo_batches SET status='confirmed' WHERE id='${batch.id}'`));
      await assert.rejects(as(db,'authenticated',ids.manager,`INSERT INTO properties(property_code,imoview_account_id,current_stage,cover_confirmed) VALUES('1',gen_random_uuid(),'confirmed',true)`));
      await assert.rejects(as(db,'authenticated',ids.owner,`DELETE FROM photo_batches WHERE id='${batch.id}'`));
      await assert.rejects(as(db,'authenticated',ids.manager,`INSERT INTO stage_history(batch_id,to_status,actor) VALUES('${batch.id}','confirmed','manager')`));
    });
    await t.test('private storage readable by staff, never writable by clients',async()=>{
      const {rows}=await db.query('SELECT * FROM storage.buckets'); assert.equal(rows.length,3); assert.ok(rows.every(r=>!r.public));
      await db.exec(`INSERT INTO storage.objects(bucket_id,name) VALUES('photos-original','sample.jpg')`);
      assert.equal((await as(db,'authenticated',ids.manager,'SELECT * FROM storage.objects')).rows.length,1);
      assert.equal((await as(db,'authenticated',ids.outsider,'SELECT * FROM storage.objects')).rows.length,0);
      await assert.rejects(as(db,'authenticated',ids.manager,`INSERT INTO storage.objects(bucket_id,name) VALUES('photos-original','other.jpg')`));
      assert.equal((await as(db,'authenticated',ids.manager,`UPDATE storage.objects SET name='overwrite.jpg' RETURNING *`)).rows.length,0);
    });
    await t.test('settings singleton exists and manager cannot change it',async()=>{
      assert.equal((await db.query('SELECT * FROM app_settings')).rows.length,1);
      assert.equal((await as(db,'authenticated',ids.manager,'UPDATE app_settings SET max_retries=99 RETURNING *')).rows.length,0);
    });
    await t.test('TRUNCATE cannot bypass RLS, including owner and CASCADE',async()=>{
      const before=(await db.query('SELECT count(*)::int AS total FROM stage_history')).rows[0].total;
      for(const [role,id] of [['anon',null],['authenticated',ids.manager],['authenticated',ids.owner]]) {
        await assert.rejects(as(db,role,id,'TRUNCATE public.brokers CASCADE'));
        await assert.rejects(as(db,role,id,'TRUNCATE public.photo_batches CASCADE'));
      }
      assert.equal((await db.query('SELECT count(*)::int AS total FROM stage_history')).rows[0].total,before);
    });
  } finally {await db.close();}
});

