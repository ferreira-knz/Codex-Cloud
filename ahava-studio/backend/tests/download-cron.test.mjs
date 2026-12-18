import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,deriveCronKey,signCron} from '../supabase/functions/download-cron/handler.mjs';
const config={url:'https://example.com',serviceKey:'server-only',webhookSecret:'webhook-only'};
async function request(task='close', offset=0, signatureTask=task) {
 const timestamp=String(Math.floor(Date.now()/1000)+offset);
 const signature=await signCron(await deriveCronKey(config.webhookSecret), `${timestamp}:${signatureTask}`);
 return new Request('https://example.com',{method:'POST',headers:{'x-ahava-timestamp':timestamp,'x-ahava-signature':signature},body:JSON.stringify({task})});
}
test('cron rejects time, signature and task mismatch',async()=>{
 const h=createHandler(config,()=>{throw Error('must not fetch');});
 for(const offset of [-91,11])assert.equal((await h(await request('close',offset))).status,401);
 assert.equal((await h(await request('close',0,'dispatch'))).status,401);
 assert.equal((await h(await request('invalid'))).status,400);
 const bad=await request();bad.headers.set('x-ahava-signature','bad');assert.equal((await h(bad)).status,401);
});
test('cron positive destinations and sanitization',async()=>{
 for(const task of ['close','dispatch']){
  const h=createHandler(config,async(url,opts)=>{assert.ok(url.endsWith(task==='close'?'batch-closer':'job-dispatcher'));assert.equal(opts.headers.authorization,'Bearer server-only');return Response.json({ok:true,closed:1,secret:'never'});});
  const r=await h(await request(task));assert.equal(r.status,200);assert.equal((await r.json()).secret,undefined);
 }
});
test('cron method, environment, size, malformed and downstream failures',async()=>{
 assert.equal((await createHandler(config)(new Request('https://example.com'))).status,405);
 assert.equal((await createHandler({})(await request())).status,503);
 const oversized=new Request('https://example.com',{method:'POST',body:'x'.repeat(1025)});assert.equal((await createHandler(config)(oversized)).status,413);
 assert.equal((await createHandler(config)(new Request('https://example.com',{method:'POST',body:'bad'}))).status,503);
 for(const f of [async()=>new Response('',{status:500}),async()=>{throw Error('secret');}])assert.equal((await createHandler(config,f)(await request())).status,503);
});
