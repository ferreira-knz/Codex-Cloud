const MAX_BODY = 262144;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const id = (value, positive = true) => Number.isSafeInteger(value) && (positive ? value > 0 : value !== 0);

function response(status, code) {
  return Response.json(status === 200 ? { ok: true } : {
    ok: false, error: 'Não foi possível processar a solicitação.', code,
  }, { status, headers: { 'cache-control': 'no-store' } });
}

async function sameSecret(a, b) {
  const digest = async value => new Uint8Array(await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(value),
  ));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

function validFile(file) {
  return object(file) && ['file_id', 'file_unique_id'].every(key =>
    typeof file[key] === 'string' && file[key].length > 0 && file[key].length <= 1024,
  ) && (file.file_size === undefined || (Number.isSafeInteger(file.file_size) && file.file_size >= 0));
}

function validateMessage(message) {
  if (!object(message) || !object(message.chat) || !object(message.from) ||
      !id(message.message_id) || !id(message.chat.id, false) ||
      !id(message.from.id) || !id(message.date)) return 'INVALID_MESSAGE';
  if (message.message_thread_id !== undefined && !id(message.message_thread_id)) return 'INVALID_TOPIC';
  for (const key of ['text', 'caption', 'media_group_id']) {
    if (message[key] !== undefined && (typeof message[key] !== 'string' ||
        message[key].length > 16384)) return 'INVALID_MESSAGE';
  }
  if (message.photo !== undefined && (!Array.isArray(message.photo) ||
      message.photo.length === 0 || !message.photo.every(file =>
        validFile(file) && id(file.width) && id(file.height)))) return 'INVALID_PHOTO';
  if (message.document !== undefined && (!object(message.document) ||
      (message.document.mime_type !== undefined && typeof message.document.mime_type !== 'string') ||
      !validFile(message.document))) return 'INVALID_DOCUMENT';
  return null;
}

async function readUpdate(request) {
  const reader = request.body?.getReader();
  if (!reader) return { error: 'INVALID_BODY', status: 400 };
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_BODY) {
        await reader.cancel();
        return { error: 'TOO_LARGE', status: 413 };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return { update: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) };
  } catch {
    return { error: 'INVALID_JSON', status: 400 };
  } finally {
    reader.releaseLock();
  }
}

async function persist(update, config, fetcher) {
  const result = await fetcher(`${config.url}/rest/v1/rpc/ingest_telegram_update`, {
    method: 'POST',
    headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`,
      'content-type': 'application/json' },
    body: JSON.stringify({ p_update: update }), signal: AbortSignal.timeout(15000),
  });
  await result.body?.cancel();
  return result.ok ? response(200) : response(503, 'PERSISTENCE_FAILED');
}

async function handle(request, config, fetcher) {
  if (request.method !== 'POST') return response(405, 'METHOD_NOT_ALLOWED');
  if (!config.secret || !config.url || !config.serviceKey) return response(503, 'NOT_CONFIGURED');
  const secret = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (secret.length > 256 || !await sameSecret(secret, config.secret)) return response(401, 'UNAUTHORIZED');
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return response(415, 'CONTENT_TYPE');
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY) return response(413, 'TOO_LARGE');
  const parsed = await readUpdate(request);
  if (parsed.error) return response(parsed.status, parsed.error);
  const update = parsed.update;
  if (!object(update) || !Number.isSafeInteger(update.update_id) || update.update_id < 0) {
    return response(400, 'INVALID_UPDATE');
  }
  if (update.message === undefined) return response(200);
  const error = validateMessage(update.message);
  if (error) return response(400, error);
  const message = update.message;
  const imageDocument = typeof message.document?.mime_type === 'string' && message.document.mime_type.startsWith('image/');
  if (!message.text && !message.photo && !imageDocument) return response(200);
  return persist(update, config, fetcher);
}

export function createHandler(config, fetcher = fetch) {
  return async request => {
    try {
      return await handle(request, config, fetcher);
    } catch {
      // Never expose provider URLs, credentials, payloads or database messages.
      return response(503, 'PERSISTENCE_FAILED');
    }
  };
}
