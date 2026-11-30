import { COLLECTIONS, getDb } from '../_lib/db.js';
import {
  sendJson, methodGuard, readJson, sanitizeResponse, parseCookies, setDeviceCookies, handleError,
} from '../_lib/http.js';
import { buildProgressUpdate, cleanStr } from '../_lib/validate.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, ['PATCH', 'POST'])) return;
  try {
    const body = await readJson(req);
    if (cleanStr(body.website || '', 200)) {
      return sendJson(res, 200, { ok: true });
    }

    const id = cleanStr(body.id || '', 120);
    const deviceId = cleanStr(body.deviceId || '', 120);
    const patch = body.patch && typeof body.patch === 'object' ? body.patch : null;

    if (!id || !deviceId || !patch) {
      return sendJson(res, 400, { error: 'bad_request', message: 'id, deviceId, and patch are required.' });
    }

    const cookies = parseCookies(req);
    const cookieDeviceId = cleanStr(cookies.arys_v3_did || '', 120);
    const deviceIds = Array.from(new Set([deviceId, cookieDeviceId].filter(Boolean)));

    const db = await getDb();
    const col = db.collection(COLLECTIONS.responses);
    const current = await col.findOne({ id, deviceId });
    if (!current) {
      return sendJson(res, 404, { error: 'not_found', message: 'Survey session not found.' });
    }

    // Block continuing another incomplete draft if this device already completed a response.
    if (current.status !== 'completed') {
      const otherDone = await col.findOne(
        { deviceId: { $in: deviceIds }, status: 'completed', id: { $ne: id } },
        { projection: { id: 1, deviceId: 1 } }
      );
      if (otherDone || cookies.arys_v3_done === '1') {
        setDeviceCookies(req, res, { deviceId: otherDone?.deviceId || deviceId, done: true });
        return sendJson(res, 409, { error: 'done', message: "You've already answered." });
      }
    }

    const $set = buildProgressUpdate(patch, current);
    const result = await col.findOneAndUpdate(
      { id, deviceId },
      { $set },
      { returnDocument: 'after' }
    );

    const updated = result?.value ?? result;
    return sendJson(res, 200, { ok: true, response: sanitizeResponse(updated) });
  } catch (err) {
    handleError(res, err);
  }
}
