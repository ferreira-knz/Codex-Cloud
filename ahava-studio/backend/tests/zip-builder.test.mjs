import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,sha} from '../supabase/functions/batch-zip-builder/handler.mjs';
import * as codec from 'fflate';
import {prepare,zipChunks,verifyArchive,crc32} from '../supabase/functions/batch-zip-builder/handler.mjs';
const id='00000000-0000-0000-0000-000000000001',data=new TextEncoder().encode('original untouched'),digest=await sha(data);
const photo={id,sequence_number:1,integrity_verified_at:'now',original_path:`02816/${id}/original/1.jpg`,original_sha256:digest,file_size_bytes:data.length};
const job={job_id:id,batch_id:id,lease_token:id,property_code:'02816',expected_photo_count:1,photos:[photo]};
const req=()=>new Request('https://example.com',{method:'POST',headers:{authorization:'Bearer service'},body:'{}'});
async function archive(){const chunks=[];for await(const c of zipChunks(prepare(job),codec,async()=>data))chunks.push(c);return new Uint8Array(Buffer.concat(chunks));}
test('real streaming archive validates bytes, entries and central CRC',async()=>{
 const zip=await archive(),manifest=[{name:'001.jpg',sha256:digest,size:data.length}];
 assert.equal((await verifyArchive(new Response(zip),manifest,codec)).size,zip.length);
 assert.deepEqual(codec.unzipSync(zip)['001.jpg'],data);
 const tiny=new ReadableStream({start(c){for(const byte of zip)c.enqueue(new Uint8Array([byte]));c.close();}});
 assert.equal((await verifyArchive(new Response(tiny),manifest,codec)).size,zip.length);
 await assert.rejects(verifyArchive(new Response(zip),manifest,codec,0));
 const bad=zip.slice(),offset=Buffer.from(bad).indexOf(Buffer.from([80,75,1,2]));bad[offset+16]^=1;
 await assert.rejects(verifyArchive(new Response(bad),manifest,codec));
 await assert.rejects(verifyArchive(new Response(zip.slice(0,-10)),manifest,codec));
 await assert.rejects(verifyArchive(new Response(zip),[{...manifest[0],sha256:'a'.repeat(64)}],codec));
 await assert.rejects(verifyArchive(new Response(zip),[{...manifest[0],name:'wrong.jpg'}],codec));
 assert.equal((crc32(new TextEncoder().encode('123456789'))^0xffffffff)>>>0,0xcbf43926);
});
test('snapshot validation and duplicate exclusion',()=>{
 for(const change of [{integrity_verified_at:null},{original_path:'../bad'},{file_size_bytes:0},{sequence_number:0},{original_sha256:'wrong'}])assert.throws(()=>prepare({...job,photos:[{...photo,...change}]}));
 assert.throws(()=>prepare({...job,property_code:'../bad'}));assert.throws(()=>prepare({...job,expected_photo_count:0}));
 assert.equal(prepare({...job,photos:[photo,{...photo,duplicate_of_photo_id:id}]}).length,1);
});
test('upload, immutable conflict recovery and dependency failures',async()=>{
 for(const mode of ['ok','conflict','claim','download','hash','upload','readback','complete']){
 let saved=await archive(),completed=false,failed=false;
 const fetcher=async(url,o)=>{
 if(url.endsWith('fail_preparation_job')){failed=true;return Response.json({ok:true});}
 if(url.endsWith('claim_preparation_job')){if(mode==='claim')throw Error('SECRET');return Response.json(job);}
 if(url.endsWith('complete_package_job')){if(mode==='complete')throw Error('SECRET');completed=true;return Response.json({ok:true});}
 if(o.method==='POST'){assert.equal(o.headers['x-upsert'],'false');if(mode==='conflict')return new Response('',{status:409});if(mode==='upload')return new Response('',{status:500});saved=new Uint8Array(await new Response(o.body).arrayBuffer());return Response.json({ok:true});}
 if(url.includes('batch-zips'))return new Response(mode==='readback'?data:saved);
 if(mode==='download')throw Error('SECRET');return new Response(mode==='hash'?new Uint8Array([1]):data);
 };
 const response=await createHandler({url:'https://example.com',serviceKey:'service'},codec,fetcher)(req());
 assert.equal(response.status,['ok','conflict'].includes(mode)?200:503);assert.equal(completed,['ok','conflict'].includes(mode));assert.ok(!(await response.text()).includes('SECRET'));if(!['ok','conflict','claim'].includes(mode))assert.ok(failed);
 }
});
test('package guards and idle queue',async()=>{
 const codec={};const cfg={url:'https://example.com',serviceKey:'service'};
 assert.equal((await createHandler(cfg,codec)(new Request('https://example.com'))).status,405);
 assert.equal((await createHandler(cfg,codec)(new Request('https://example.com',{method:'POST'}))).status,401);
 assert.equal((await createHandler({},codec)(new Request('https://example.com',{method:'POST'}))).status,503);
 const req=new Request('https://example.com',{method:'POST',headers:{authorization:'Bearer service'},body:'{}'});
 assert.deepEqual(await(await createHandler(cfg,codec,async()=>Response.json(null))(req)).json(),{ok:true,idle:true});
 assert.equal((await sha(new Uint8Array())).length,64);
});
