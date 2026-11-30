import crypto from 'node:crypto';
import { parseCookies, sendJson } from './http.js';

const ADMIN_COOKIE = 'arys_v3_admin';
const SESSION_TTL_MS = 24 * 3600 * 1000;

function getAdminPass() {
  return process.env.ADMIN_PASS || 'arys';
}

function getSigningKey() {
  const secret = process.env.ADMIN_SECRET || `${getAdminPass()}:${process.env.MONGODB_URI || 'arys_v3_local'}`;
  return crypto.createHash('sha256').update(secret).digest();
}

export function verifyPasscode(input) {
  if (typeof input !== 'string' || !input) return false;
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(getAdminPass()).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (typeof token !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return false;

  const expected = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function setAdminCookie(req, res, token) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${isHttps ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=${encodeURIComponent(token)}; ${attrs}`);
}

export function clearAdminCookie(req, res) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const attrs = `Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=; ${attrs}`);
}

export function requireAdmin(req, res) {
  const cookies = parseCookies(req);
  const cookieToken = cookies[ADMIN_COOKIE];
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = cookieToken || bearer;

  if (!verifySessionToken(token)) {
    sendJson(res, 401, { error: 'unauthorized', message: 'Admin authentication required.' });
    return false;
  }
  return true;
}
