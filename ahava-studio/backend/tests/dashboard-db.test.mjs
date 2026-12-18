import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('dashboard counts enforce staff and include empty stages', async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE TABLE auth.users(id uuid primary key,email text,invited_at timestamptz,raw_user_meta_data jsonb default '{}');CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;CREATE TABLE storage.buckets(id text primary key,name text,public boolean);CREATE TABLE storage.objects(id uuid,bucket_id text);`);
  await db.exec(await readFile(new URL('../db/schemas.sql',import.meta.url),'utf8'));
  const uid='00000000-0000-0000-0000-000000000001';
  await db.query("insert into auth.users(id,email,invited_at) values($1,'test@example.com',now())",[uid]);
  await db.exec("insert into photo_batches(telegram_chat_id,status) values(1,'awaiting_edit'),(2,'failed')");
  await db.exec('SET ROLE authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
  const counts=(await db.query('select get_dashboard_counts() x')).rows[0].x;
  assert.equal(counts.total_batches,2);assert.equal(counts.by_status.awaiting_edit,1);assert.equal(counts.by_status.received,0);assert.equal(Object.keys(counts.by_status).length,9);assert.equal(counts.open_exceptions,0);
  await db.exec('RESET ROLE');await db.query("select set_config('request.jwt.claim.sub','',false)");await db.query("update profiles set role='owner' where id=$1",[uid]);await db.exec('SET ROLE authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);assert.equal((await db.query('select get_dashboard_counts() x')).rows[0].x.total_batches,2);
  await db.query("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',false)");await assert.rejects(db.query('select get_dashboard_counts()'));
  await db.exec('RESET ROLE; SET ROLE anon');await assert.rejects(db.query('select get_dashboard_counts()'));
 } finally {await db.close();}
});
