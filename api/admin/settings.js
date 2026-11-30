import { COLLECTIONS, getDb, getSurveySettings } from '../_lib/db.js';
import { requireAdmin } from '../_lib/auth.js';
import { sendJson, methodGuard, readJson, handleError } from '../_lib/http.js';
import { CLASS_LABELS, DEFAULT_SETTINGS } from '../../src/config.js';

const CLASS_KEYS = Object.keys(CLASS_LABELS);
const VAL_KEYS = ['P', 'A', 'B', 'C'];

function bad(message) {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = 'invalid_settings';
  return err;
}

function validateSettings(raw, current) {
  if (!raw || typeof raw !== 'object') throw bad('Settings payload is required.');

  const quota = Number(raw.quota ?? current.quota);
  if (!Number.isInteger(quota) || quota < 1 || quota > 1000000) {
    throw bad('Quota must be a whole number between 1 and 1,000,000.');
  }

  const paused = Boolean(raw.paused);

  const rawSteps = Array.isArray(raw.q9Steps) ? raw.q9Steps : current.q9Steps;
  const q9Steps = Array.from(
    new Set(rawSteps.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x >= 0))
  ).sort((a, b) => a - b);
  if (q9Steps.length < 3) {
    throw bad('Q9 price steps must contain at least 3 valid non-negative numbers.');
  }

  const values = {};
  const srcVals = raw.values && typeof raw.values === 'object' ? raw.values : current.values;
  for (const cls of CLASS_KEYS) {
    const incomingCls = srcVals[cls] || current.values[cls] || DEFAULT_SETTINGS.values[cls];
    values[cls] = {};
    for (const k of VAL_KEYS) {
      const n = Number(incomingCls[k]);
      if (!Number.isFinite(n) || n < 0) {
        throw bad(`Invalid value for ${CLASS_LABELS[cls]} (${k}).`);
      }
      values[cls][k] = n;
    }
  }

  return { quota, paused, q9Steps, values };
}

export default async function handler(req, res) {
  if (!methodGuard(req, res, ['PUT', 'POST'])) return;
  if (!requireAdmin(req, res)) return;

  try {
    const body = await readJson(req);
    const db = await getDb();
    const current = await getSurveySettings(db);
    const next = validateSettings(body, current);

    await db.collection(COLLECTIONS.settings).updateOne(
      { _id: 'survey_v3' },
      { $set: { ...next, updatedAt: new Date() } },
      { upsert: true }
    );

    return sendJson(res, 200, { ok: true, settings: next });
  } catch (err) {
    handleError(res, err);
  }
}
