const LIMIT = 20 * 1024 * 1024;
const uuid = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reply = (status, data) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
export async function sha(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
async function equal(a, b) {
  const x = await sha(new TextEncoder().encode(a)),
    y = await sha(new TextEncoder().encode(b));
  let n = 0;
  for (let i = 0; i < x.length; i++) n |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return n === 0;
}
export async function readBytes(r, limit = LIMIT) {
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit)
    throw Error("download_failed");
  const reader = r.body.getReader(),
    parts = [];
  let n = 0;
  try {
    for (;;) {
      const x = await reader.read();
      if (x.done) break;
      n += x.value.length;
      if (n > limit) {
        await reader.cancel();
        throw Error("download_failed");
      }
      parts.push(x.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!n) throw Error("invalid_image");
  const bytes = new Uint8Array(n);
  let offset = 0;
  for (const p of parts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  return bytes;
}
export function imageInfo(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let width, height, ext, mime;
  if (
    b.length >= 24 &&
    b.slice(0, 8).every((x, i) => x === [137, 80, 78, 71, 13, 10, 26, 10][i])
  ) {
    width = v.getUint32(16);
    height = v.getUint32(20);
    ext = "png";
    mime = "image/png";
  } else if (
    b.length >= 12 &&
    b[0] === 255 &&
    b[1] === 216 &&
    b[b.length - 2] === 255 &&
    b[b.length - 1] === 217
  ) {
    let p = 2;
    while (p + 8 < b.length) {
      if (b[p++] !== 255) continue;
      while (b[p] === 255) p++;
      const marker = b[p++];
      if (marker === 217 || marker === 218) break;
      if (marker === 216 || marker === 1 || (marker >= 208 && marker <= 215))
        continue;
      const len = v.getUint16(p);
      if (len < 2 || p + len > b.length) break;
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(marker)
      ) {
        height = v.getUint16(p + 3);
        width = v.getUint16(p + 5);
        break;
      }
      p += len;
    }
    ext = "jpg";
    mime = "image/jpeg";
  } else if (
    b.length >= 30 &&
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  ) {
    const type = String.fromCharCode(...b.slice(12, 16));
    if (type === "VP8X") {
      width = 1 + b[24] + b[25] * 256 + b[26] * 65536;
      height = 1 + b[27] + b[28] * 256 + b[29] * 65536;
    } else if (
      type === "VP8 " &&
      b[23] === 157 &&
      b[24] === 1 &&
      b[25] === 42
    ) {
      width = v.getUint16(26, true) & 16383;
      height = v.getUint16(28, true) & 16383;
    } else if (type === "VP8L" && b[20] === 47) {
      width = 1 + b[21] + ((b[22] & 63) << 8);
      height = 1 + (b[22] >> 6) + (b[23] << 2) + ((b[24] & 15) << 10);
    }
    ext = "webp";
    mime = "image/webp";
  }
  if (!width || !height || width > 100000 || height > 100000)
    throw Error("invalid_image");
  return { width, height, ext, mime };
}
export function createHandler(c, fetcher = fetch) {
  const headers = {
    apikey: c.serviceKey,
    authorization: `Bearer ${c.serviceKey}`,
  };
  const call = (url, options = {}) =>
    fetcher(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  async function rpc(name, data) {
    const r = await call(`${c.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!r.ok) throw Error("persistence_failed");
    return r.json();
  }
  return async (req) => {
    let job;
    try {
      if (req.method !== "POST")
        return reply(405, { ok: false, code: "method_not_allowed" });
      if (!c.url || !c.serviceKey || !c.botToken)
        return reply(503, { ok: false, code: "not_configured" });
      if (
        !(await equal(
          req.headers.get("authorization") ?? "",
          `Bearer ${c.serviceKey}`,
        ))
      )
        return reply(401, { ok: false, code: "unauthorized" });
      let input;
      try {
        if (Number(req.headers.get("content-length")) > 1024)
          return reply(413, { ok: false });
        const text = new TextDecoder().decode(
          await readBytes(new Response(req.body), 1024),
        );
        input = JSON.parse(text || "{}");
      } catch {
        return reply(400, { ok: false });
      }
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        (input.job_id !== undefined && !uuid(input.job_id))
      )
        return reply(400, { ok: false });
      job = await rpc("claim_download_job", { p_job_id: input.job_id ?? null });
      if (!job) return reply(200, { ok: true, idle: true });
      if (
        !uuid(job.batch_id) ||
        !uuid(job.job_id) ||
        !uuid(job.photo_id) ||
        !uuid(job.lease_token) ||
        !/^[A-Za-z0-9_-]{1,40}$/.test(job.property_code) ||
        !Number.isInteger(job.sequence_number) ||
        job.sequence_number < 1
      )
        throw Error("invalid_job");
      const meta = await call(
        `https://api.telegram.org/bot${c.botToken}/getFile`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ file_id: job.file_id }),
        },
      );
      if (!meta.ok) throw Error("telegram_failed");
      const data = await meta.json(),
        path = data.result?.file_path;
      if (
        !data.ok ||
        typeof path !== "string" ||
        !/^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(path)
      )
        throw Error("telegram_failed");
      const bytes = await readBytes(
        await call(`https://api.telegram.org/file/bot${c.botToken}/${path}`),
      );
      const info = imageInfo(bytes),
        hash = await sha(bytes),
        name = `${job.property_code}/${job.batch_id}/original/${job.sequence_number}${job.repair ? `_r${job.attempts}` : ""}.${info.ext}`;
      const uploaded = await call(
        `${c.url}/storage/v1/object/photos-original/${name}`,
        {
          method: "POST",
          headers: {
            ...headers,
            "content-type": info.mime,
            "x-upsert": "false",
          },
          body: bytes,
        },
      );
      if (!uploaded.ok && uploaded.status !== 409 && uploaded.status !== 400)
        throw Error("storage_failed");
      const saved = await readBytes(
        await call(
          `${c.url}/storage/v1/object/authenticated/photos-original/${name}`,
          { headers },
        ),
      );
      if (saved.length !== bytes.length || (await sha(saved)) !== hash)
        throw Error("storage_mismatch");
      await rpc("complete_download_job", {
        p_job_id: job.job_id,
        p_lease_token: job.lease_token,
        p_original_path: name,
        p_sha256: hash,
        p_size: bytes.length,
        p_width: info.width,
        p_height: info.height,
      });
      return reply(200, {
        ok: true,
        photo_id: job.photo_id,
        original_path: name,
        sha256: hash,
        size: bytes.length,
      });
    } catch {
      if (job?.job_id && job?.lease_token) {
        try {
          await rpc("fail_download_job", {
            p_job_id: job.job_id,
            p_lease_token: job.lease_token,
            p_error_code: "download_failed",
          });
        } catch {}
      }
      return reply(503, { ok: false, code: "download_failed" });
    }
  };
}
