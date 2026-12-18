import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,imageInfo,readBytes} from '../supabase/functions/photo-downloader/handler.mjs';
const c={url:'https://example.test',serviceKey:'private',botToken:'token'};
const id='00000000-0000-0000-0000-000000000001';
const png=new Uint8Array(24);png.set([137,80,78,71,13,10,26,10]);png[19]=10;png[23]=20;
const request=(body='{}',auth='Bearer private')=>new Request(c.url,{method:'POST',headers:{authorization:auth},body});
test('authorization and empty queue',async()=>{
 let calls=0;const h=createHandler(c,async()=>{calls++;return Response.json(null)});
 assert.equal((await h(request('{}','bad'))).status,401);assert.equal(calls,0);
 assert.equal((await h(request())).status,200);assert.equal(calls,1);
 assert.equal((await h(request('bad'))).status,400);assert.equal((await h(request('{"job_id":"bad"}'))).status,400);
 assert.equal((await h(new Request(c.url))).status,405);
 assert.equal((await createHandler({})(request())).status,503);
});
test('downloads original and verifies persisted hash',async()=>{
 const seen=[];const h=createHandler(c,async(url,opt)=>{
  seen.push([url,opt]);
  if(url.endsWith('claim_download_job'))return Response.json({job_id:id,photo_id:id,batch_id:id,lease_token:id,property_code:'02816',sequence_number:1,file_id:'file'});
  if(url.endsWith('getFile'))return Response.json({ok:true,result:{file_path:'photos/file.jpg'}});
  if(url.includes('/file/bot')||url.includes('/object/authenticated/'))return new Response(png);
  return Response.json({ok:true});
 });
 const r=await h(request());assert.equal(r.status,200);assert.match((await r.json()).original_path,/02816\/.*\/original\/1.png/);
 assert.ok(seen.some(([url,opt])=>url.includes('/object/photos-original/')&&opt.headers['x-upsert']==='false'));
 assert.ok(seen.some(([url])=>url.endsWith('complete_download_job')));
});
test('rejects unsafe provider paths and reports sanitized failure',async()=>{
 let failed=false;const h=createHandler(c,async(url)=>{
  if(url.endsWith('claim_download_job'))return Response.json({job_id:id,photo_id:id,batch_id:id,lease_token:id,property_code:'02816',sequence_number:1,file_id:'file'});
  if(url.endsWith('getFile'))return Response.json({ok:true,result:{file_path:'../private'}});
  if(url.endsWith('fail_download_job')){failed=true;return Response.json({})}
  throw Error('must not fetch file');
 });
 assert.equal((await h(request())).status,503);assert.equal(failed,true);
});
test('image and byte validation',async()=>{
 assert.deepEqual(imageInfo(png),{width:10,height:20,ext:'png',mime:'image/png'});
 assert.throws(()=>imageInfo(new Uint8Array(24)));
 await assert.rejects(readBytes(new Response(new Uint8Array())));
 await assert.rejects(readBytes(new Response('bad',{status:500})));
});

test('real JPEG dimensions',()=>{const b=new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDjaKKK9Q8c/9k=','base64'));const i=imageInfo(b);assert.equal(i.width,2);assert.equal(i.height,3)});

test('real WEBP dimensions',()=>{const b=new Uint8Array(Buffer.from('UklGRjQAAABXRUJQVlA4ICgAAACQAQCdASoCAAMAAUAmJZgCdLoAA5gA/vKpf9XYnwn6D/uOwN13iAAA','base64'));const i=imageInfo(b);assert.equal(i.width,2);assert.equal(i.height,3)});

function scenario(change={}){
 const job={job_id:id,photo_id:id,batch_id:id,lease_token:id,property_code:'02816',sequence_number:1,file_id:'file',...change.job};
 const seen=[];const fetcher=async(url,opt)=>{
  seen.push(url);
  if(change.network)throw Error('private provider details');
  if(url.endsWith('claim_download_job'))return change.claimFail?new Response('{}',{status:500}):Response.json(job);
  if(url.endsWith('fail_download_job'))return change.failRpc?new Response('{}',{status:500}):Response.json({});
  if(url.endsWith('getFile'))return change.metaFail?new Response('{}',{status:500}):Response.json({ok:change.metaOk??true,result:{file_path:change.path??'photos/a.jpg'}});
  if(url.includes('/file/bot'))return new Response(change.invalidImage?new Uint8Array([1,2]):png);
  if(url.includes('/object/authenticated/'))return new Response(change.mismatch?new Uint8Array(24):change.short?new Uint8Array(1):png);
  if(url.includes('/object/photos-original/'))return new Response('{}',{status:change.uploadStatus??200});
  if(url.endsWith('complete_download_job'))return new Response('{}',{status:change.completeFail?500:200});
  throw Error('unexpected');
 };return {h:createHandler(c,fetcher),seen};
}
test('recovery and all dependency failures',async()=>{
 for(const status of [400,409]){const {h}=scenario({uploadStatus:status});assert.equal((await h(request())).status,200)}
 for(const change of [{claimFail:true},{network:true},{job:{sequence_number:0}},{metaFail:true},{metaOk:false},{path:'https://evil.test/a.jpg'},{path:'photos/%2e.jpg'},{invalidImage:true},{mismatch:true},{short:true},{uploadStatus:500},{completeFail:true},{completeFail:true,failRpc:true}]){
  const {h}=scenario(change);const r=await h(request());assert.equal(r.status,503,JSON.stringify(change));assert.ok(!(await r.text()).includes('private'));
 }
});
test('bounded bodies and malformed input',async()=>{
 const {h}=scenario();for(const body of ['null','[]','{"job_id":false}'])assert.equal((await h(request(body))).status,400);
 assert.equal((await h(request(' '.repeat(1025)))).status,400);
 const req=new Request(c.url,{method:'POST',headers:{authorization:'Bearer private','content-length':'2048'},body:'{}'});assert.equal((await h(req)).status,413);
 await assert.rejects(readBytes(new Response('abc'),2));
 await assert.rejects(readBytes(new Response('a',{headers:{'content-length':'30000000'}})));
});
test('WebP extended and lossless signatures',()=>{
 for(const type of ['VP8X','VP8L']){const b=new Uint8Array(30);b.set(Buffer.from('RIFF'));b.set(Buffer.from('WEBP'),8);b.set(Buffer.from(type),12);if(type==='VP8L')b[20]=47;assert.equal(imageInfo(b).width,1)}
 const b=new Uint8Array(30);b.set(Buffer.from('RIFF'));b.set(Buffer.from('WEBP'),8);assert.throws(()=>imageInfo(b));
});

test('repair downloads to immutable versioned path',async()=>{const h=createHandler(c,async(url,opt)=>{
 if(url.endsWith('claim_download_job'))return Response.json({job_id:id,photo_id:id,batch_id:id,lease_token:id,property_code:'02816',sequence_number:1,file_id:'file',repair:true,attempts:2});
 if(url.endsWith('getFile'))return Response.json({ok:true,result:{file_path:'photos/file.jpg'}});
 if(url.includes('/file/bot')||url.includes('/object/authenticated/'))return new Response(png);
 if(url.includes('/object/photos-original/'))assert.ok(url.endsWith('/1_r2.png'));
 return Response.json({ok:true});});assert.equal((await(await h(request())).json()).original_path,`02816/${id}/original/1_r2.png`);});
