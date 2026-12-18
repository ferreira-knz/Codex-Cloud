export async function deriveCronKey(webhookSecret) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ahava-download-cron-v1:${webhookSecret}`));
  return [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, '0')).join('');
}

export async function signCron(key, message) {
  const encoder = new TextEncoder();
  const imported = await crypto.subtle.importKey('raw', encoder.encode(key), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', imported, encoder.encode(message));
  return [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, '0')).join('');
}

const reply = (status, body) => Response.json(body, {status, headers:{'cache-control':'no-store'}});

async function readBounded(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 1024) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  } finally { reader.releaseLock(); }
}

export function createHandler({url, serviceKey, webhookSecret}, fetcher = fetch) {
  return async request => {
    if (request.method !== 'POST') return reply(405, {ok:false});
    if (!url || !serviceKey || !webhookSecret) return reply(503, {ok:false});
    try {
      const text = await readBounded(request);
      if (text === null) return reply(413, {ok:false});
      const {task} = JSON.parse(text);
      if (!['close','dispatch'].includes(task)) return reply(400, {ok:false});
      const timestamp = request.headers.get('x-ahava-timestamp') ?? '';
      const now = Math.floor(Date.now()/1000);
      if (!/^\d{10}$/.test(timestamp) || Number(timestamp) < now-90 || Number(timestamp) > now+10) {
        return reply(401, {ok:false});
      }
      const signature = request.headers.get('x-ahava-signature') ?? '';
      const expected = await signCron(await deriveCronKey(webhookSecret), `${timestamp}:${task}`);
      let different = signature.length ^ expected.length;
      for (let i=0; i<expected.length; i++) different |= expected.charCodeAt(i) ^ (signature.charCodeAt(i)||0);
      if (different) return reply(401, {ok:false});
      const path = task === 'close' ? 'batch-closer' : 'job-dispatcher';
      const result = await fetcher(`${url}/functions/v1/${path}`, {
        method:'POST', headers:{authorization:`Bearer ${serviceKey}`,'content-type':'application/json'},
        body:'{}', signal:AbortSignal.timeout(120000), redirect:'error',
      });
      if (!result.ok) return reply(503, {ok:false});
      const data = await result.json();
      return reply(200, {ok:data.ok===true,closed:data.closed,pending_identification:data.pending_identification,
        ambiguous:data.ambiguous,attempted:data.attempted,completed:data.completed,failed:data.failed});
    } catch { return reply(503, {ok:false,code:'CRON_FAILED'}); }
  };
}
