import { COLLECTIONS, getDb } from '../_lib/db.js';
import { requireAdmin } from '../_lib/auth.js';
import { sendJson, methodGuard, handleError } from '../_lib/http.js';
import { toCsv } from '../../src/lib/util.js';

const ANSWER_COLS = [
  'id', 'status', 'startedAt', 'completedAt', 'durationSec', 'src', 'device', 'geared',
  'q1', 'class', 'age', 'city', 'q3', 'q4', 'budget', 'brands', 'brandsOther',
  'q5', 'q7', 'q7b', 'q8', 'q9Start', 'q9Trail', 'q11', 'newBrandDiscount', 'q12', 'q10',
  'openText', 'flags',
  'orderQ4', 'orderBrands', 'orderQ7', 'orderQ8', 'orderQ12', 'timingsSec',
];

const CONTACT_COLS = ['responseId', 'name', 'phone', 'email', 'consentAt'];

function sendCsv(res, filename, csv) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(csv);
}

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  if (!requireAdmin(req, res)) return;

  try {
    const url = new URL(req.url, 'http://localhost');
    const type = url.searchParams.get('type');
    const db = await getDb();

    if (type === 'answers') {
      const all = await db.collection(COLLECTIONS.responses)
        .find({}, { projection: { _id: 0, ipHash: 0, userAgent: 0, deviceId: 0 } })
        .sort({ startedAt: 1 })
        .toArray();

      const rows = all.map((r) => ({
        id: r.id,
        status: r.status,
        startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : '',
        completedAt: r.completedAt ? new Date(r.completedAt).toISOString() : '',
        durationSec: r.durationSec ?? '',
        src: r.src || '',
        device: r.device || '',
        geared: r.geared ?? '',
        q1: r.answers?.q1 ?? '',
        class: r.cls ?? '',
        age: r.answers?.age ?? '',
        city: r.answers?.city ?? '',
        q3: r.answers?.q3 ?? '',
        q4: Array.isArray(r.answers?.q4) ? r.answers.q4.join('|') : (r.answers?.q4 ?? ''),
        budget: r.answers?.budget ?? '',
        brands: Array.isArray(r.answers?.brands) ? r.answers.brands.join('|') : (r.answers?.brands ?? ''),
        brandsOther: r.answers?.brandsOther ?? '',
        q5: r.answers?.q5 ?? '',
        q7: r.answers?.q7 ?? '',
        q7b: r.answers?.q7b ?? '',
        q8: r.answers?.q8 ?? '',
        q9Start: r.q9?.start ?? '',
        q9Trail: (r.q9?.trail || []).map((t) => `${t.price}:${t.answer}`).join('|'),
        q11: r.answers?.q11 ?? '',
        newBrandDiscount: typeof r.answers?.q5 === 'number' && typeof r.answers?.q11 === 'number'
          ? r.answers.q5 - r.answers.q11
          : '',
        q12: Array.isArray(r.answers?.q12) ? r.answers.q12.join('|') : (r.answers?.q12 ?? ''),
        q10: r.answers?.q10 ?? '',
        openText: r.answers?.openText ?? '',
        flags: (r.flags || []).join('|'),
        orderQ4: (r.orders?.q4 || []).join('|'),
        orderBrands: (r.orders?.brands || []).join('|'),
        orderQ7: (r.orders?.q7 || []).join('|'),
        orderQ8: (r.orders?.q8 || []).join('|'),
        orderQ12: (r.orders?.q12 || []).join('|'),
        timingsSec: Object.entries(r.timings || {}).map(([k, v]) => `${k}:${Math.round(v / 1000)}`).join('|'),
      }));

      return sendCsv(res, 'arys-v3-answers.csv', toCsv(ANSWER_COLS, rows));
    }

    if (type === 'contacts') {
      const contacts = await db.collection(COLLECTIONS.contacts)
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: 1 })
        .toArray();

      const rows = contacts.map((c) => ({
        responseId: c.responseId || '',
        name: c.name || '',
        phone: c.phone || '',
        email: c.email || '',
        consentAt: c.consentAt || '',
      }));

      return sendCsv(res, 'arys-v3-contacts.csv', toCsv(CONTACT_COLS, rows));
    }

    return sendJson(res, 400, { error: 'bad_request', message: 'type must be "answers" or "contacts".' });
  } catch (err) {
    handleError(res, err);
  }
}
