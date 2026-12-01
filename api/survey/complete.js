import { COLLECTIONS, getDb } from '../_lib/db.js';
import {
  sendJson, methodGuard, readJson, sanitizeResponse, parseCookies, setDeviceCookies, handleError,
} from '../_lib/http.js';
import { buildProgressUpdate, cleanStr, sanitizeContact } from '../_lib/validate.js';
import { BRAND_TRAP } from '../../src/config.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  try {
    const body = await readJson(req);
    if (cleanStr(body.website || '', 200)) {
      return sendJson(res, 200, { ok: true });
    }

    const id = cleanStr(body.id || '', 120);
    const deviceId = cleanStr(body.deviceId || '', 120);
    if (!id || !deviceId) {
      return sendJson(res, 400, { error: 'bad_request', message: 'id and deviceId are required.' });
    }

    const cookies = parseCookies(req);
    const cookieDeviceId = cleanStr(cookies.arys_v3_did || '', 120);
    const deviceIds = Array.from(new Set([deviceId, cookieDeviceId].filter(Boolean)));

    const db = await getDb();
    const responsesCol = db.collection(COLLECTIONS.responses);
    const contactsCol = db.collection(COLLECTIONS.contacts);

    const current = await responsesCol.findOne({ id, deviceId });
    if (!current) {
      return sendJson(res, 404, { error: 'not_found', message: 'Survey session not found.' });
    }

    if (current.status === 'completed') {
      setDeviceCookies(req, res, { deviceId, done: true });
      return sendJson(res, 200, { ok: true, response: sanitizeResponse(current) });
    }

    const otherDone = await responsesCol.findOne(
      { deviceId: { $in: deviceIds }, status: 'completed', id: { $ne: id } },
      { projection: { id: 1, deviceId: 1 } }
    );
    if (otherDone || cookies.arys_v3_done === '1') {
      setDeviceCookies(req, res, { deviceId: otherDone?.deviceId || deviceId, done: true });
      return sendJson(res, 409, { error: 'done', message: "You've already answered." });
    }

    const contact = sanitizeContact(body.contact);
    const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
    const merged = buildProgressUpdate(patch, current);

    const now = Date.now();
    const durationSec = Math.max(0, Math.round((now - current.startedAt) / 1000));
    const finalAnswers = merged.answers || current.answers || {};
    const flags = new Set(Array.isArray(current.flags) ? current.flags : []);
    if (durationSec < 60) flags.add('fast_under_60s');
    if (Array.isArray(finalAnswers.brands) && finalAnswers.brands.includes(BRAND_TRAP)) {
      flags.add('false_brand_claim');
    } else {
      flags.delete('false_brand_claim');
    }

    if (contact) {
      if (contact.phone) {
        const dup = await contactsCol.findOne(
          { phone: contact.phone, responseId: { $ne: id } },
          { projection: { _id: 1 } }
        );
        if (dup) flags.add('duplicate_phone');
      }
      await contactsCol.updateOne(
        { responseId: id },
        {
          $set: {
            responseId: id,
            name: contact.name,
            phone: contact.phone,
            email: contact.email,
            consentAt: contact.consentAt,
            updatedAt: now,
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true }
      );
    }

    const reached = new Set([...(merged.reached || current.reached || []), 'thanks']);
    const result = await responsesCol.findOneAndUpdate(
      { id, deviceId },
      {
        $set: {
          ...merged,
          status: 'completed',
          step: 'thanks',
          reached: Array.from(reached),
          completedAt: now,
          durationSec,
          flags: Array.from(flags),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' }
    );

    setDeviceCookies(req, res, { deviceId, done: true });
    const updated = result?.value ?? result;
    return sendJson(res, 200, { ok: true, response: sanitizeResponse(updated) });
  } catch (err) {
    handleError(res, err);
  }
}
