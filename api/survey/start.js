import crypto from 'node:crypto';
import { COLLECTIONS, getDb, getSurveySettings } from '../_lib/db.js';
import {
  sendJson, methodGuard, readJson, getIpHash, sanitizeResponse,
  parseCookies, setDeviceCookies, handleError,
} from '../_lib/http.js';
import { cleanStr, sanitizeDeviceType } from '../_lib/validate.js';

const HOUR_MS = 3600 * 1000;
const MAX_STARTS_PER_DEVICE_HOUR = 5;
const MAX_STARTS_PER_IP_HOUR = 20;

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  try {
    const body = await readJson(req);
    const honeypot = cleanStr(body.website || '', 200);
    const bodyDeviceId = cleanStr(body.deviceId || '', 120);
    const cookies = parseCookies(req);
    const cookieDeviceId = cleanStr(cookies.arys_v3_did || '', 120);
    const deviceId = bodyDeviceId || cookieDeviceId;
    const deviceIds = Array.from(new Set([bodyDeviceId, cookieDeviceId].filter(Boolean)));
    const src = cleanStr(body.src || '', 120);
    const device = sanitizeDeviceType(body.device);

    const now = Date.now();
    const blankResponse = {
      id: crypto.randomUUID(),
      deviceId: deviceId || crypto.randomUUID(),
      status: 'started',
      startedAt: now,
      updatedAt: now,
      completedAt: null,
      durationSec: null,
      src,
      device,
      geared: null,
      cls: null,
      step: 'q1',
      reached: ['q1'],
      answers: {},
      q9: { start: null, trail: [] },
      orders: {},
      timings: {},
      flags: [],
    };

    // Honeypot triggered: silently accept without saving to MongoDB.
    if (honeypot) {
      return sendJson(res, 200, { ok: true, response: blankResponse });
    }

    if (!deviceId) {
      return sendJson(res, 400, { error: 'missing_device', message: 'deviceId is required.' });
    }

    if (cookies.arys_v3_done === '1') {
      return sendJson(res, 409, { error: 'done', message: "You've already answered." });
    }

    const db = await getDb();
    const settings = await getSurveySettings(db);
    if (settings.paused) {
      return sendJson(res, 403, { error: 'paused', message: 'This survey is paused.' });
    }

    const responsesCol = db.collection(COLLECTIONS.responses);
    const existingDone = await responsesCol.findOne(
      { deviceId: { $in: deviceIds }, status: 'completed' },
      { projection: { id: 1, deviceId: 1 } }
    );
    if (existingDone) {
      setDeviceCookies(req, res, { deviceId: existingDone.deviceId, done: true });
      return sendJson(res, 409, { error: 'done', message: "You've already answered." });
    }

    const ipHash = getIpHash(req);
    const rateCol = db.collection(COLLECTIONS.rateLimits);
    const windowStart = now - HOUR_MS;
    const [deviceCount, ipCount] = await Promise.all([
      rateCol.countDocuments({ key: { $in: deviceIds.map((d) => `dev:${d}`) }, createdAt: { $gt: windowStart } }),
      rateCol.countDocuments({ key: `ip:${ipHash}`, createdAt: { $gt: windowStart } }),
    ]);

    if (deviceCount >= MAX_STARTS_PER_DEVICE_HOUR || ipCount >= MAX_STARTS_PER_IP_HOUR) {
      return sendJson(res, 429, { error: 'limited', message: 'Too many attempts. Please try again in an hour.' });
    }

    const expireAt = new Date(now + HOUR_MS);
    await rateCol.insertMany([
      { key: `dev:${deviceId}`, createdAt: now, expireAt },
      { key: `ip:${ipHash}`, createdAt: now, expireAt },
    ]);

    const doc = {
      ...blankResponse,
      ipHash,
      userAgent: cleanStr(req.headers['user-agent'] || '', 300),
    };
    await responsesCol.insertOne(doc);
    setDeviceCookies(req, res, { deviceId });

    return sendJson(res, 201, { ok: true, response: sanitizeResponse(doc) });
  } catch (err) {
    handleError(res, err);
  }
}
