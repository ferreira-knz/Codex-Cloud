import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Image} from 'imagescript';
import {createHandler} from '../supabase/functions/batch-integrity-check/handler.mjs';
import {sha} from '../supabase/functions/photo-downloader/handler.mjs';
const id='00000000-0000-0000-0000-000000000001';
const config={url:'https://example.test',serviceKey:'private'};
const request=(body='{}',auth='Bearer private')=>new Request(config.url,{method:'POST',headers:{authorization:auth},body});
const decode=(bytes,opts)=>Image.decode(bytes,opts);
async function fixture(bytes,change={},decodeFn=decode){
 const photo={id,sequence_number:1,original_path:`02816/${id}/original/1.png`,original_sha256:await sha(bytes),file_size_bytes:bytes.length,...change};let report,failed=false;
 const h=createHandler(config,decodeFn,async(url,opts)=>{
 if(url.endsWith('claim_preparation_job'))return Response.json({job_id:id,lease_token:id,batch_id:id,property_code:'02816',photos:[photo]});
 if(url.endsWith('complete_integrity_job')){report=JSON.parse(opts.body).p_report;return Response.json({ok:true,valid:report.every(p=>p.valid),corrupted:report.filter(p=>!p.valid).map(p=>p.photo_id)});}
 if(url.endsWith('fail_preparation_job')){failed=true;return Response.json({ok:true});}
 return new Response(bytes);
 });return {h,get report(){return report},get failed(){return failed}};
}
test('guards and idle do not decode or fetch unauthorized',async()=>{
 assert.equal((await createHandler(config,decode)(request('{}','bad'))).status,401);
 assert.equal((await createHandler(config,decode)(new Request(config.url))).status,405);
 assert.equal((await createHandler({},decode)(request())).status,503);
 const idle=createHandler(config,decode,async()=>Response.json(null));assert.equal((await idle(request())).status,200);
 assert.equal((await idle(request('{"job_id":"bad"}'))).status,400);
 assert.equal((await idle(request('bad'))).status,503);
});
test('full PNG decoding and metadata comparisons',async()=>{
 const bytes=await new Image(2,2).encodePNG();const f=await fixture(bytes);assert.equal((await f.h(request())).status,200);assert.equal(f.report[0].valid,true);assert.equal(f.report[0].width,2);
 for(const change of [{original_sha256:'a'.repeat(64)},{file_size_bytes:1}]){const f=await fixture(bytes,change);await f.h(request());assert.equal(f.report[0].valid,false);}
});
test('damaged pixels fail despite valid header',async()=>{
 const bytes=await new Image(2,2).encodePNG();const bad=bytes.slice();bad[Math.floor(bad.length/2)]^=255;const f=await fixture(bad);await f.h(request());assert.equal(f.report[0].valid,false);
 const truncated=await fixture(bytes.slice(0,24));await truncated.h(request());assert.equal(truncated.report[0].valid,false);
});
test('unsafe references and dependency failures stay controlled',async()=>{
 const bytes=await new Image(2,2).encodePNG();const f=await fixture(bytes,{original_path:'../private'});assert.equal((await f.h(request())).status,503);assert.equal(f.failed,true);
 assert.equal((await createHandler(config,decode,async()=>new Response('',{status:500}))(request())).status,503);
 assert.equal((await createHandler(config,decode,async()=>{throw Error('secret')})(request())).status,503);
});
test('real JPEG and WebP pixels decode without conversion',async()=>{
 for(const encode of ['encodeJPEG','encodeWebP']){
 const image=new Image(3,2);const bytes=await image[encode]();const f=await fixture(bytes);await f.h(request());assert.equal(f.report[0].valid,true);assert.equal(f.report[0].width,3);assert.equal(f.report[0].height,2);
 const bad=await fixture(bytes.slice(0,Math.max(24,bytes.length-12)));await bad.h(request());assert.equal(bad.report[0].valid,false);
 }
});
test('decoder checks native pixel orientation without transformations',async()=>{
 const bytes=await new Image(2,3).encodeJPEG();let options;
 const f=await fixture(bytes,{},async(b,o)=>{options=o;return Image.decode(b,o)});
 await f.h(request());assert.equal(f.report[0].valid,true);
 assert.deepEqual(options,{maxPixels:12000000,applyOrientation:false,applyColorProfile:false,gainMap:false,threads:1});
});
