import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../supabase/functions/telegram-webhook-control/handler.mjs';
const token='test-bootstrap';
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
const request=action=>new Request('https://control.invalid',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({action})});
function fixture(url='') { const calls=[]; const fetcher=async(u,o)=>{calls.push([u,o]);const method=u.split('/').at(-1);if(method==='setWebhook')url=JSON.parse(o.body).url;return Response.json({ok:true,result:method==='getMe'?{username:'ahava_studio_fotos_bot'}:method==='getWebhookInfo'?{url,pending_update_count:0}:true});};return {calls,handler:createHandler({bootstrapSha256:hash,botToken:'private',webhookSecret:'secret',fetcher})}; }
test('rejects missing authentication',async()=>{const f=fixture();assert.equal((await f.handler(new Request('https://x',{method:'POST'}))).status,401);assert.equal(f.calls.length,0);});
test('configures fixed webhook without dropping pending updates',async()=>{const f=fixture();assert.equal((await f.handler(request('configure'))).status,200);const body=JSON.parse(f.calls.find(c=>c[0].endsWith('setWebhook'))[1].body);assert.equal(body.drop_pending_updates,false);assert.equal(body.max_connections,1);assert.equal(body.secret_token,'secret');});
test('refuses replacing foreign webhook',async()=>{const f=fixture('https://foreign.invalid');assert.equal((await f.handler(request('configure'))).status,409);assert.equal(f.calls.length,2);});
test('status output contains no token',async()=>{const f=fixture();const r=await f.handler(request('status'));assert.equal(r.status,200);assert.equal((await r.text()).includes('private'),false);});
test('rejects unknown action',async()=>{assert.equal((await fixture().handler(request('oops'))).status,400);});

test('method guard and missing environment',async()=>{
 assert.equal((await fixture().handler(new Request('https://x'))).status,405);
 const h=createHandler({bootstrapSha256:hash,botToken:'',webhookSecret:'s'});
 assert.equal((await h(request('status'))).status,503);
});
test('malformed and oversized body',async()=>{
 const raw=body=>new Request('https://x',{method:'POST',headers:{authorization:`Bearer ${token}`},body});
 assert.equal((await fixture().handler(raw('{'))).status,503);
 assert.equal((await fixture().handler(raw('x'.repeat(1025)))).status,413);
});
function custom(fetcher){return createHandler({bootstrapSha256:hash,botToken:'private',webhookSecret:'secret',fetcher});}
test('rejects unexpected bot without attempting configuration',async()=>{
 const h=custom(async()=>Response.json({ok:true,result:{username:'other'}}));
 assert.equal((await h(request('configure'))).status,409);
});
test('provider errors and rejected fetch return generic failure',async()=>{
 for(const fetcher of [async()=>Response.json({ok:false,description:'private-token'}),async()=>{throw Error('private-token');},async()=>Response.json({}, {status:500})]){
  const r=await custom(fetcher)(request('status'));assert.equal(r.status,503);assert.equal((await r.text()).includes('private-token'),false);
 }
});
test('unconfirmed registration fails closed',async()=>{
 const h=custom(async u=>Response.json({ok:true,result:u.endsWith('getMe')?{username:'ahava_studio_fotos_bot'}:u.endsWith('getWebhookInfo')?{url:'',pending_update_count:0}:true}));
 assert.equal((await h(request('configure'))).status,503);
});
test('probe checks unauthorized and authorized requests',async()=>{
 const calls=[];
 const h=custom(async(u,o)=>{
  calls.push(u);
  if(u.includes('api.telegram.org'))return Response.json({ok:true,result:u.endsWith('getMe')?{username:'ahava_studio_fotos_bot'}:{url:'https://fotqaelmrdtuiqwosbea.supabase.co/functions/v1/telegram-webhook',pending_update_count:2,last_error_date:1,last_error_message:'private provider error'}});
  return Response.json({ok:true},{status:o.headers['X-Telegram-Bot-Api-Secret-Token']==='secret'?200:401});
 });
 const r=await h(request('probe'));assert.equal(r.status,200);const body=await r.json();assert.deepEqual(body.probe,{unauthorized_status:401,authorized_status:200});assert.equal(body.last_error_message,'Telegram reports a delivery error');assert.equal(calls.length,4);
});
test('failed webhook probe returns generic error',async()=>{
 const h=custom(async u=>u.includes('api.telegram.org')?Response.json({ok:true,result:u.endsWith('getMe')?{username:'ahava_studio_fotos_bot'}:{url:'',pending_update_count:0}}):Response.json({ok:true}));
 assert.equal((await h(request('probe'))).status,503);
});
