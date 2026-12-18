import {sha,readBytes,imageInfo} from '../photo-downloader/handler.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
const reply=(status,data)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
export function createHandler(c,decodeImage,fetcher=fetch){
 return async req=>{
  let job; const deadline=Date.now()+30000;
  const headers={authorization:`Bearer ${c.serviceKey}`,apikey:c.serviceKey};
  const call=(url,opts={})=>fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(10000,deadline-Date.now())))});
  async function rpc(name,data){const r=await call(`${c.url}/rest/v1/rpc/${name}`,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('persistence_failed');return r.json()}
  try{
   if(req.method!=='POST')return reply(405,{ok:false});
   if(!c.url||!c.serviceKey)return reply(503,{ok:false});
   const a=await sha(new TextEncoder().encode(req.headers.get('authorization')??'')),b=await sha(new TextEncoder().encode(`Bearer ${c.serviceKey}`));let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);if(diff)return reply(401,{ok:false});
   const input=JSON.parse(new TextDecoder().decode(await readBytes(new Response(req.body),1024)));
   if(input.job_id!==undefined&&!uuid(input.job_id))return reply(400,{ok:false});
   job=await rpc('claim_preparation_job',{p_job_type:'verify',p_job_id:input.job_id??null});
   if(!job)return reply(200,{ok:true,idle:true});
   if(!uuid(job.job_id)||!uuid(job.lease_token)||!uuid(job.batch_id)||!/^[A-Za-z0-9_-]{1,40}$/.test(job.property_code)||!Array.isArray(job.photos)||!job.photos.length||job.photos.length>100)throw Error('invalid_job');
   const report=[],seen=new Set();
   for(const p of job.photos){
    if(Date.now()>=deadline)throw Error('budget_exceeded');
    if(!uuid(p.id)||seen.has(p.id)||!Number.isSafeInteger(p.sequence_number)||p.sequence_number<1)throw Error('invalid_job');seen.add(p.id);
    const prefix=`${job.property_code}/${job.batch_id}/original/${p.sequence_number}`;
    if(typeof p.original_path!=='string'||!new RegExp('^'+prefix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:_r[0-9]+)?\\.(jpg|png|webp)$').test(p.original_path))throw Error('invalid_path');
    const r=await call(`${c.url}/storage/v1/object/authenticated/photos-original/${p.original_path}`,{headers});
    if(!r.ok)throw Error('storage_failed');
    const bytes=await readBytes(r),hash=await sha(bytes);
    const item={photo_id:p.id,original_path:p.original_path,sha256:hash,size:bytes.length,width:0,height:0,valid:false,error:'invalid_image'};
    try{
     const info=imageInfo(bytes);
     if(info.ext==='webp'&&new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true)+8!==bytes.length)throw Error('truncated_image');
     if(info.width*info.height>12000000)throw Error('pixel_limit');
     const image=await decodeImage(bytes,{maxPixels:12000000,applyOrientation:false,applyColorProfile:false,gainMap:false,threads:1});
     if(image.width!==info.width||image.height!==info.height||image.bitmap.length!==image.width*image.height*4)throw Error('decode_failed');
     item.width=image.width;item.height=image.height;
     if(hash!==p.original_sha256||bytes.length!==Number(p.file_size_bytes))throw Error('integrity_failed');
     item.valid=true;delete item.error;
    }catch{}
    report.push(item);
   }
   if(Date.now()>=deadline)throw Error('budget_exceeded');
   const result=await rpc('complete_integrity_job',{p_job_id:job.job_id,p_lease_token:job.lease_token,p_report:report});
   return reply(200,{ok:result.ok===true,valid:result.valid,total:report.length,unique:result.unique,corrupted:result.corrupted,duplicates:result.duplicates});
  }catch{
   if(job?.job_id&&job?.lease_token){try{await rpc('fail_preparation_job',{p_job_id:job.job_id,p_lease_token:job.lease_token,p_error_code:'integrity_failed'})}catch{}}
   return reply(503,{ok:false,code:'INTEGRITY_FAILED'});
  }
 };
}
