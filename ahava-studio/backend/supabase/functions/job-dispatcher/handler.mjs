import {authorized} from '../batch-closer/handler.mjs';
export function createHandler({url,serviceKey},fetcher=fetch){return async req=>{
 if(req.method!=='POST')return Response.json({ok:false},{status:405});
 if(!url||!serviceKey)return Response.json({ok:false},{status:503});
 if(!await authorized(req,serviceKey))return Response.json({ok:false},{status:401});
 let attempted=0,completed=0,failed=0;const end=Date.now()+110000;
 try{
  const body=await req.text();if(body.length>1024)return Response.json({ok:false},{status:413});JSON.parse(body||'{}');
  const stages=['photo-downloader','batch-integrity-check','batch-zip-builder'];
  for(let i=0;i<3&&Date.now()<end;i++){
   // Never claim a stage with less time than its own execution budget.
   if(end-Date.now()<[57000,31000,46000][i])continue;
   const r=await fetcher(`${url}/functions/v1/${stages[i]}`,{method:'POST',headers:{authorization:`Bearer ${serviceKey}`,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(Math.max(1,end-Date.now()))});
   if(!r.ok){failed++;continue;}const data=await r.json();if(data.idle||data.status==='idle')continue;
   attempted++;if(data.ok)completed++;else failed++;
  }
  return Response.json({ok:true,attempted,completed,failed});
 }catch{return Response.json({ok:false,attempted,completed,failed:failed+1},{status:503});}
};}
