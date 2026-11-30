import { COLLECTIONS, getDb } from '../_lib/db.js';
import {
  sendJson, methodGuard, readJson, parseCookies, clearDeviceCookies, handleError,
} from '../_lib/http.js';
import { cleanStr } from '../_lib/validate.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  try {
    if (process.env.VERCEL_ENV === 'production' && process.env.ALLOW_TEST_RESET !== 'true') {
      return sendJson(res, 403, { error: 'forbidden', message: 'Reset is disabled in production.' });
    }

    const body = await readJson(req);
    const bodyDeviceId = cleanStr(body.deviceId || '', 120);
    const cookies = parseCookies(req);
    const cookieDeviceId = cleanStr(cookies.arys_v3_did || '', 120);
    const deviceIds = Array.from(new Set([bodyDeviceId, cookieDeviceId].filter(Boolean)));

    if (deviceIds.length > 0) {
      const db = await getDb();
      const responsesCol = db.collection(COLLECTIONS.responses);
      const contactsCol = db.collection(COLLECTIONS.contacts);
      const rateCol = db.collection(COLLECTIONS.rateLimits);

      const docs = await responsesCol
        .find({ deviceId: { $in: deviceIds } }, { projection: { id: 1 } })
        .toArray();
      const responseIds = docs.map((d) => d.id).filter(Boolean);

      await Promise.all([
        responsesCol.deleteMany({ deviceId: { $in: deviceIds } }),
        responseIds.length ? contactsCol.deleteMany({ responseId: { $in: responseIds } }) : Promise.resolve(),
        rateCol.deleteMany({ key: { $in: deviceIds.map((d) => `dev:${d}`) } }),
      ]);
    }

    clearDeviceCookies(req, res);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    handleError(res, err);
  }
}
