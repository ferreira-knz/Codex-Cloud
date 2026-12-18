import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('repair preserves original reference until new version commits',async()=>{const db=new PGlite();try{
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE TABLE auth.users(id uuid primary key,email text,invited_at timestamptz,raw_user_meta_data jsonb default '{}');CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;CREATE TABLE storage.buckets(id text primary key,name text,public boolean);CREATE TABLE storage.objects(id uuid,bucket_id text);`);
await db.exec(await readFile(new URL('../db/schemas.sql',import.meta.url),'utf8'));
await db.exec(`INSERT INTO brokers(full_name,telegram_user_id) VALUES('Test',77)`);
const b=(await db.query(`INSERT INTO photo_batches(telegram_chat_id,broker_id,detected_property_code,intake_finalized_at,expected_photo_count) SELECT 77,id,'02816',now(),1 FROM brokers RETURNING id`)).rows[0];
const path=`02816/${b.id}/original/1.jpg`;
const p=(await db.query(`INSERT INTO photos(batch_id,telegram_file_id,telegram_file_unique_id,sequence_number,display_order,status,original_path) VALUES($1,'f','u',1,1,'corrupted',$2) RETURNING id`,[b.id,path])).rows[0];
await db.query(`INSERT INTO processing_jobs(batch_id,photo_id,job_type,attempts,max_attempts) VALUES($1,$2,'download',1,4)`,[b.id,p.id]);
const j=(await db.query('SELECT claim_download_job() x')).rows[0].x;assert.equal(j.repair,true);assert.equal(j.attempts,2);
await assert.rejects(db.query('SELECT complete_download_job($1,$2,$3,$4,10,10,10)',[j.job_id,j.lease_token,path,'a'.repeat(64)]));
assert.equal((await db.query('SELECT original_path FROM photos WHERE id=$1',[p.id])).rows[0].original_path,path);
await db.query('SELECT complete_download_job($1,$2,$3,$4,10,10,10)',[j.job_id,j.lease_token,path.replace('1.jpg','1_r2.jpg'),'a'.repeat(64)]);
assert.equal((await db.query('SELECT original_path FROM photos WHERE id=$1',[p.id])).rows[0].original_path,path.replace('1.jpg','1_r2.jpg'));
// One transient verification failure plus three corrupt reports preceded repair.
await db.query("UPDATE processing_jobs SET attempts=4,max_attempts=4,status='queued' WHERE batch_id=$1 AND job_type='verify'",[b.id]);
await db.query("UPDATE processing_jobs SET status='running',attempts=4,lease_token=gen_random_uuid(),locked_at=now() WHERE id=$1",[j.job_id]);
const finalJob=(await db.query('SELECT lease_token FROM processing_jobs WHERE id=$1',[j.job_id])).rows[0];
await db.query("UPDATE photos SET status='corrupted' WHERE id=$1",[p.id]);await db.query("UPDATE photo_batches SET status='received' WHERE id=$1",[b.id]);
await db.query('SELECT complete_download_job($1,$2,$3,$4,10,10,10)',[j.job_id,finalJob.lease_token,path.replace('1.jpg','1_r4.jpg'),'b'.repeat(64)]);
const verification=(await db.query("SELECT claim_preparation_job('verify') x")).rows[0].x;
assert.ok(verification?.lease_token);
assert.equal((await db.query("SELECT attempts,max_attempts FROM processing_jobs WHERE batch_id=$1 AND job_type='verify'",[b.id])).rows[0].attempts,5);

}finally{await db.close()}});
