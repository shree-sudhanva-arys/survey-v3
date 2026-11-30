import crypto from 'node:crypto';

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function methodGuard(req, res, allowed) {
  const list = Array.isArray(allowed) ? allowed : [allowed];
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', list.join(', '));
    res.end();
    return false;
  }
  if (!list.includes(req.method)) {
    res.setHeader('Allow', list.join(', '));
    sendJson(res, 405, { error: 'method_not_allowed', message: `Method ${req.method} not allowed.` });
    return false;
  }
  return true;
}

export async function readJson(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body || '{}');
      } catch {
        const err = new Error('Invalid JSON body.');
        err.statusCode = 400;
        throw err;
      }
    }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) {
      const err = new Error('Request body too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON body.');
    err.statusCode = 400;
    throw err;
  }
}

export function getIpHash(req) {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd)
    ? fwd[0]
    : typeof fwd === 'string'
      ? fwd.split(',')[0].trim()
      : req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
  const salt = process.env.ADMIN_PASS || 'arys_v3_salt';
  return crypto.createHash('sha256').update(`${salt}:${raw}`).digest('hex').slice(0, 24);
}

export function sanitizeResponse(doc) {
  if (!doc) return null;
  const { _id, ipHash, userAgent, ...rest } = doc;
  return rest;
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function setDeviceCookies(req, res, { deviceId, done = false }) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 24 * 3600}${isHttps ? '; Secure' : ''}`;
  const cookies = [];
  if (deviceId) cookies.push(`arys_v3_did=${encodeURIComponent(deviceId)}; ${attrs}`);
  if (done) cookies.push(`arys_v3_done=1; ${attrs}`);
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
}

export function clearDeviceCookies(req, res) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', [
    `arys_v3_did=; ${attrs}`,
    `arys_v3_done=; ${attrs}`,
  ]);
}

export function handleError(res, err) {
  const status = err.statusCode || 500;
  if (status >= 500) {
    console.error('[api error]', err);
  }
  sendJson(res, status, {
    error: err.code || 'server_error',
    message: status >= 500 ? 'Internal server error.' : err.message,
  });
}
