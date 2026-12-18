import {createHash} from 'node:crypto';
const MAX=256*1024*1024;
const json=(status,body)=>Response.json(body,{status});
const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
export async function sha(bytes){return createHash('sha256').update(bytes).digest('hex');}
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
export function crc32(bytes,crc=0xffffffff){for(const n of bytes)crc=crcTable[(crc^n)&255]^(crc>>>8);return crc>>>0;}
async function read(response,limit,deadline=Infinity){
 if(!response.ok||!response.body)throw Error('storage');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){if(Date.now()>=deadline)throw Error('deadline');const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>limit){await reader.cancel();throw Error('limit')}chunks.push(x.value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return bytes;
}
export function prepare(job){
 if(!uuid(job.batch_id)||!uuid(job.job_id)||!uuid(job.lease_token)||!/^[A-Za-z0-9_-]{1,40}$/.test(job.property_code))throw Error('job');
 const photos=job.photos.filter(p=>!p.duplicate_of_photo_id).sort((a,b)=>a.sequence_number-b.sequence_number);
 if(!photos.length||photos.length!==job.expected_photo_count||photos.length>100||photos.reduce((s,p)=>s+Number(p.file_size_bytes),0)>MAX)throw Error('limit');
 const seen=new Set();
 return photos.map((p,index)=>{
  const prefix=`${job.property_code}/${job.batch_id}/original/`;
  if(!p.integrity_verified_at||!uuid(p.id)||!Number.isSafeInteger(p.sequence_number)||p.sequence_number<1||seen.has(p.sequence_number)||!Number.isSafeInteger(Number(p.file_size_bytes))||Number(p.file_size_bytes)<=0||Number(p.file_size_bytes)>20*1024*1024||!/^[a-f0-9]{64}$/.test(p.original_sha256))throw Error('snapshot');
  seen.add(p.sequence_number);
  const suffix=p.original_path?.startsWith(prefix)?p.original_path.slice(prefix.length):'';
  const match=suffix.match(/^(\d+)(?:_r\d+)?\.(jpg|png|webp)$/);
  if(!match||Number(match[1])!==p.sequence_number)throw Error('path');
  return {...p,name:String(index+1).padStart(3,'0')+'.'+match[2]};
 });
}
// Generator retains one original (<=20MiB), never all originals or the archive.
export async function* zipChunks(photos,codec,download){
 let output=[],failure;
 const zip=new codec.Zip((error,data)=>{if(error)failure=error;else output.push(data)});
 for(const p of photos){
  const bytes=await download(p);
  if(bytes.length!==Number(p.file_size_bytes)||await sha(bytes)!==p.original_sha256)throw Error('integrity');
  const file=new codec.ZipPassThrough(p.name);file.mtime=new Date(1980,0,1,0,0,0);zip.add(file);file.push(bytes,true);
  if(failure)throw failure;
  for(const chunk of output)yield chunk;output=[];
 }
 zip.end();if(failure)throw failure;for(const chunk of output)yield chunk;
}
function stream(generator,deadline){return new ReadableStream({async pull(controller){try{if(Date.now()>=deadline)throw Error('deadline');const x=await generator.next();if(x.done)controller.close();else controller.enqueue(x.value)}catch(e){controller.error(e)}},async cancel(){await generator.return()}});}
function checkDirectory(tail,total,records){
 const v=new DataView(tail.buffer,tail.byteOffset,tail.byteLength),base=total-tail.length;
 let e=tail.length-22;while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
 if(e<0||e+22+v.getUint16(e+20,true)!==tail.length||v.getUint16(e+8,true)!==records.length||v.getUint16(e+10,true)!==records.length)throw Error('directory');
 let offset=v.getUint32(e+16,true)-base;const start=offset;
 for(const r of records){
  if(offset<0||offset+46>e||v.getUint32(offset,true)!==0x02014b50||v.getUint16(offset+10,true)!==0||v.getUint32(offset+16,true)!==r.crc||v.getUint32(offset+20,true)!==r.size||v.getUint32(offset+24,true)!==r.size)throw Error('crc');
  const length=v.getUint16(offset+28,true),name=new TextDecoder().decode(tail.subarray(offset+46,offset+46+length));if(name!==r.name)throw Error('directory');
  offset+=46+length+v.getUint16(offset+30,true)+v.getUint16(offset+32,true);
 }
 if(offset!==e||offset-start!==v.getUint32(e+12,true))throw Error('directory');
}
export async function verifyArchive(response,manifest,codec,deadline=Infinity){
 if(!response.ok||!response.body)throw Error('readback');
 const records=[],hash=createHash('sha256');let size=0,tail=new Uint8Array(),failure;
 const unzip=new codec.Unzip(file=>{
  const expected=manifest[records.length];if(!expected||file.name!==expected.name||file.compression!==0)throw Error('entry');
  const record={name:file.name,size:0,crc:0xffffffff,done:false};records.push(record);const digest=createHash('sha256');
  file.ondata=(error,data,final)=>{if(error){failure=error;return}record.size+=data.length;if(record.size>expected.size)throw Error('entry limit');digest.update(data);record.crc=crc32(data,record.crc);if(final){record.done=true;record.crc=(record.crc^0xffffffff)>>>0;if(record.size!==expected.size||digest.digest('hex')!==expected.sha256)throw Error('entry hash')}};
  file.start();
 });
 const reader=response.body.getReader();
 try{for(;;){if(Date.now()>=deadline)throw Error('deadline');const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>MAX+65536)throw Error('limit');hash.update(x.value);unzip.push(x.value,false);const keep=Math.min(65536,tail.length+x.value.length),next=new Uint8Array(keep);if(x.value.length>=keep)next.set(x.value.subarray(x.value.length-keep));else{next.set(tail.subarray(tail.length-(keep-x.value.length)));next.set(x.value,keep-x.value.length)}tail=next;}unzip.push(new Uint8Array(),true)}finally{await reader.cancel();reader.releaseLock()}
 if(failure||records.length!==manifest.length||records.some(r=>!r.done))throw Error('entries');checkDirectory(tail,size,records);return {size,hash:hash.digest('hex')};
}
export function createHandler(config,codec,fetcher=fetch){return async request=>{
 let job;const headers={authorization:`Bearer ${config.serviceKey}`,apikey:config.serviceKey};const deadline=Date.now()+45000;
 const call=(path,options={})=>fetcher(config.url+path,{...options,redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(15000,deadline-Date.now())))});
 async function rpc(name,args){const r=await call('/rest/v1/rpc/'+name,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(args)});if(!r.ok)throw Error('rpc');return r.json()}
 try{
  if(request.method!=='POST')return json(405,{ok:false});if(!config.url||!config.serviceKey)return json(503,{ok:false});
  const actual=await sha(new TextEncoder().encode(request.headers.get('authorization')??'')),expected=await sha(new TextEncoder().encode(`Bearer ${config.serviceKey}`));let difference=0;for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^expected.charCodeAt(i);if(difference)return json(401,{ok:false});
  const input=JSON.parse(new TextDecoder().decode(await read(new Response(request.body),1024))||'{}');if(!input||Array.isArray(input)||typeof input!=='object'||input.job_id!==undefined&&!uuid(input.job_id))return json(400,{ok:false});
  job=await rpc('claim_preparation_job',{p_job_type:'package',p_job_id:input.job_id??null});if(!job)return json(200,{ok:true,idle:true});const photos=prepare(job);
  const manifest=photos.map(p=>({photo_id:p.id,name:p.name,sha256:p.original_sha256,size:Number(p.file_size_bytes)})),path=`${job.property_code}/${job.batch_id}/original.zip`;
  const generator=zipChunks(photos,codec,async p=>read(await call('/storage/v1/object/authenticated/photos-original/'+p.original_path,{headers}),20*1024*1024,deadline));
  const uploaded=await call('/storage/v1/object/batch-zips/'+path,{method:'POST',headers:{...headers,'content-type':'application/zip','x-upsert':'false'},body:stream(generator,deadline),duplex:'half'});
  if(!uploaded.ok&&![400,409].includes(uploaded.status))throw Error('upload');
  const result=await verifyArchive(await call('/storage/v1/object/authenticated/batch-zips/'+path,{headers}),manifest,codec,deadline);
  await rpc('complete_package_job',{p_job_id:job.job_id,p_lease_token:job.lease_token,p_path:path,p_sha256:result.hash,p_size:result.size,p_manifest:manifest});
  return json(200,{ok:true,zip_path:path,files:manifest.length,size:result.size,sha256:result.hash});
 }catch{if(job)try{await rpc('fail_preparation_job',{p_job_id:job.job_id,p_lease_token:job.lease_token,p_error_code:'package_failed'})}catch{}return json(503,{ok:false,code:'PACKAGE_FAILED'});}
};}

