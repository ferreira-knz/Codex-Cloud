const reply=(status,body)=>Response.json(body,{status});
export async function authorized(req,key){
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([hash(req.headers.get('authorization')??''),hash(`Bearer ${key}`)]);
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
export function createHandler({url,serviceKey},fetcher=fetch){return async req=>{
 if(req.method!=='POST')return reply(405,{ok:false});
 if(!url||!serviceKey)return reply(503,{ok:false});
 if(!await authorized(req,serviceKey))return reply(401,{ok:false});
 try{
  const body=await req.text();if(body.length>1024)return reply(413,{ok:false});JSON.parse(body||'{}');
  const r=await fetcher(`${url}/rest/v1/rpc/close_due_batches`,{method:'POST',headers:{authorization:`Bearer ${serviceKey}`,apikey:serviceKey,'content-type':'application/json'},body:'{"p_limit":50}',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error();const data=await r.json();
  return reply(200,{ok:true,closed:Number(data.closed)||0,pending_identification:Number(data.pending_identification)||0,ambiguous:Number(data.ambiguous)||0});
 }catch{return reply(503,{ok:false,code:'CLOSE_FAILED'});}
};}
