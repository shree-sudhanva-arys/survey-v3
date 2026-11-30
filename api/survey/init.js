import { COLLECTIONS, getDb, getSurveySettings, publicSettings } from '../_lib/db.js';
import {
  sendJson, methodGuard, sanitizeResponse, parseCookies, setDeviceCookies, handleError,
} from '../_lib/http.js';
import { cleanStr, WEEK_MS } from '../_lib/validate.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  try {
    const db = await getDb();
    const settingsDoc = await getSurveySettings(db);
    const settings = publicSettings(settingsDoc);

    const url = new URL(req.url, 'http://localhost');
    const queryDeviceId = cleanStr(url.searchParams.get('deviceId') || '', 120);
    const draftId = cleanStr(url.searchParams.get('draftId') || '', 120);
    const cookies = parseCookies(req);
    const cookieDeviceId = cleanStr(cookies.arys_v3_did || '', 120);
    const deviceIds = Array.from(new Set([queryDeviceId, cookieDeviceId].filter(Boolean)));

    if (cookies.arys_v3_done === '1') {
      return sendJson(res, 200, { gate: 'done', resume: null, settings });
    }

    if (deviceIds.length === 0) {
      return sendJson(res, 200, {
        gate: settings.paused ? 'paused' : null,
        resume: null,
        settings,
      });
    }

    const col = db.collection(COLLECTIONS.responses);
    const doneDoc = await col.findOne(
      { deviceId: { $in: deviceIds }, status: 'completed' },
      { projection: { id: 1, deviceId: 1 } }
    );
    if (doneDoc) {
      setDeviceCookies(req, res, { deviceId: doneDoc.deviceId, done: true });
      return sendJson(res, 200, { gate: 'done', resume: null, settings });
    }

    if (settings.paused) {
      return sendJson(res, 200, { gate: 'paused', resume: null, settings });
    }

    if (!cookieDeviceId && queryDeviceId) {
      setDeviceCookies(req, res, { deviceId: queryDeviceId });
    }

    const cutoff = Date.now() - WEEK_MS;
    let resumeDoc = null;
    if (draftId) {
      resumeDoc = await col.findOne({
        id: draftId,
        deviceId: { $in: deviceIds },
        status: { $ne: 'completed' },
        updatedAt: { $gt: cutoff },
      });
    }
    if (!resumeDoc) {
      resumeDoc = await col.findOne(
        { deviceId: { $in: deviceIds }, status: { $ne: 'completed' }, updatedAt: { $gt: cutoff } },
        { sort: { updatedAt: -1 } }
      );
    }

    const sanitized = sanitizeResponse(resumeDoc);
    if (sanitized && sanitized.step === 'q6') sanitized.step = 'q7';

    return sendJson(res, 200, {
      gate: null,
      resume: sanitized,
      settings,
    });
  } catch (err) {
    handleError(res, err);
  }
}
