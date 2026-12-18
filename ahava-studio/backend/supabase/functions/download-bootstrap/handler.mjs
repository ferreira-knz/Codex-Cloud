import {deriveCronKey} from '../download-cron/handler.mjs';
const batch='7e7b269b-cb90-4a21-a240-2f22777e0462';
async function sha(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export function createHandler({url,serviceKey,bootstrapSha256,expiresAt,webhookSecret},fetcher=fetch){return async req=>{
 if(!Number.isFinite(expiresAt)||Date.now()>expiresAt)return Response.json({ok:false},{status:410});
 if(req.method!=='POST')return Response.json({ok:false},{status:405});
 if(!url||!serviceKey||!bootstrapSha256)return Response.json({ok:false},{status:503});
 const token=(req.headers.get('authorization')??'').replace(/^Bearer /,'');
 if(await sha(new TextEncoder().encode(token))!==bootstrapSha256)return Response.json({ok:false},{status:401});
 const headers={authorization:`Bearer ${serviceKey}`,apikey:serviceKey,'content-type':'application/json'};
 async function call(path,body){const r=await fetcher(url+path,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error();return r.json();}
 try{
  const text=await req.text();if(text.length>1024)return Response.json({ok:false},{status:413});const {action}=JSON.parse(text);
  if(action==='install'){if(!webhookSecret)throw Error();await call('/rest/v1/rpc/configure_download_automation',{p_key:await deriveCronKey(webhookSecret)});return Response.json({ok:true});}
  if(action==='close'){const d=await call('/functions/v1/batch-closer',{});return Response.json({ok:d.ok===true,closed:d.closed,pending_identification:d.pending_identification,ambiguous:d.ambiguous});}
  if(action==='download'){const d=await call('/functions/v1/photo-downloader',{});return Response.json({ok:d.ok===true,idle:d.idle===true,job_id:d.job_id,photo_id:d.photo_id,status:d.status});}
  if(action==='verify'){
   const r=await fetcher(`${url}/rest/v1/photos?batch_id=eq.${batch}&select=original_path,original_sha256,file_size_bytes,width,height&order=sequence_number`,{headers,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error();const rows=await r.json();const verified=[];
   for(const p of rows){if(!p.original_path)throw Error();const f=await fetcher(`${url}/storage/v1/object/authenticated/photos-original/${p.original_path}`,{headers,signal:AbortSignal.timeout(20000)});if(!f.ok)throw Error();const bytes=await f.arrayBuffer();verified.push({path:p.original_path,size:bytes.byteLength,size_match:bytes.byteLength===Number(p.file_size_bytes),width:p.width,height:p.height,hash_match:await sha(bytes)===p.original_sha256});}
   return Response.json({ok:verified.length>0&&verified.every(p=>p.hash_match&&p.size_match),photos:verified});
  }
  return Response.json({ok:false},{status:400});
 }catch{return Response.json({ok:false,code:'OPERATION_FAILED'},{status:503});}
};}
