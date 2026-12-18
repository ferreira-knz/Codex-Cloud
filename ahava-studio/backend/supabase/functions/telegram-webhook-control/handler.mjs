const URL_FIXED='https://fotqaelmrdtuiqwosbea.supabase.co/functions/v1/telegram-webhook';
const json=(body,status=200)=>Response.json(body,{status});
const failure=(status,code)=>json({ok:false,error:'Operação não concluída.',code},status);
async function digest(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function createHandler({bootstrapSha256,botToken,webhookSecret,fetcher=fetch}) {
  return async req=>{
    if(req.method!=='POST')return failure(405,'method_not_allowed');
    const bearer=req.headers.get('authorization')??'';
    if(!bootstrapSha256||!botToken||!webhookSecret)return failure(503,'configuration_missing');
    const actual=await digest(bearer.startsWith('Bearer ')?bearer.slice(7):'');
    let different=actual.length^bootstrapSha256.length;
    for(let i=0;i<actual.length;i++)different|=actual.charCodeAt(i)^(bootstrapSha256.charCodeAt(i)||0);
    if(different)return failure(401,'unauthorized');
    try {
      const body=await req.text();
      if(body.length>1024)return failure(413,'payload_too_large');
      const {action}=JSON.parse(body);
      if(!['configure','status','probe'].includes(action))return failure(400,'invalid_action');
      async function telegram(method,payload={}){
        const res=await fetcher(`https://api.telegram.org/bot${botToken}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
        const data=await res.json();if(!res.ok||data.ok!==true)throw Error('provider_failure');return data.result;
      }
      const me=await telegram('getMe');
      if(me.username!=='ahava_studio_fotos_bot')return failure(409,'unexpected_bot');
      let info=await telegram('getWebhookInfo');
      if(info.url&&info.url!==URL_FIXED)return failure(409,'foreign_webhook');
      if(action==='configure'){
        await telegram('setWebhook',{url:URL_FIXED,secret_token:webhookSecret,max_connections:1,allowed_updates:['message'],drop_pending_updates:false});
        info=await telegram('getWebhookInfo');
        if(info.url!==URL_FIXED)return failure(503,'registration_unconfirmed');
      }
      let probe;
      if(action==='probe'){
        const invoke=secret=>fetcher(URL_FIXED,{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify({update_id:0,callback_query:{id:'health-probe'}}),signal:AbortSignal.timeout(10000)});
        const unauthorized=await invoke('invalid-probe');const valid=await invoke(webhookSecret);
        probe={unauthorized_status:unauthorized.status,authorized_status:valid.status};
        if(unauthorized.status!==401||valid.status!==200)return failure(503,'probe_failed');
      }
      return json({ok:true,username:me.username,url:info.url,pending_update_count:info.pending_update_count,last_error_date:info.last_error_date??null,last_error_message:info.last_error_message?'Telegram reports a delivery error':null,...(probe?{probe}:{})});
    }catch{return failure(503,'operation_failed');}
  };
}
