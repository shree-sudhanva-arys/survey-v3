import { COLLECTIONS, getDb, getSurveySettings } from '../_lib/db.js';
import { requireAdmin } from '../_lib/auth.js';
import { sendJson, methodGuard, handleError } from '../_lib/http.js';
import {
  CITIES, Q1_OPTIONS, Q4_LAST, Q4_OPTIONS, BUDGET_OPTIONS,
  BRAND_OPTIONS, BRAND_OTHER, BRAND_NONE, Q8_OPTIONS, Q12_OPTIONS, Q10_OPTIONS,
} from '../../src/config.js';
import { ageBand, AGE_BANDS } from '../../src/lib/util.js';

const FUNNEL_STEPS = [
  'q1', 'q2', 'q3', 'q4', 'budget', 'brands', 'reveal',
  'q5', 'q7', 'q8', 'q9', 'q11', 'q12', 'q10', 'thanks',
];
const TIMING_STEPS = FUNNEL_STEPS.filter((s) => s !== 'thanks');
const STEP_LABELS = {
  q1: 'Q1 Ride',
  q2: 'Q2 Age & City',
  q3: 'Q3 Pre-reveal EV',
  q4: 'Q4 Objections',
  budget: 'Q5 Budget',
  brands: 'Q6 Brands',
  reveal: 'Reveal',
  q5: 'Q7 Post-reveal',
  q7: 'Q8 Choice',
  q8: 'Q9 Switch',
  q9: 'Q10 Price',
  q11: 'Q11 Big brand',
  q12: 'Q12 Comfort',
  q10: 'Q13 Launch',
  thanks: 'Completed',
};
const Q4_ORDER = [...Q4_OPTIONS, Q4_LAST];
const BRAND_ORDER = [...BRAND_OPTIONS, BRAND_OTHER, BRAND_NONE];
const Q7_ORDER = ['this', 'petrol', 'electric', 'none'];
const Q7B_ORDER = ['this', 'electric', 'neither'];
const Q1_ORDER = Q1_OPTIONS.map((o) => o.id);

function toList(val) {
  return Array.isArray(val) ? val : (val ? [val] : []);
}

function tally(list, order) {
  const counts = {};
  for (const v of list) {
    if (v !== undefined && v !== null && v !== '') {
      counts[v] = (counts[v] || 0) + 1;
    }
  }
  const keys = order ? [...order, ...Object.keys(counts).filter((k) => !order.includes(k))] : Object.keys(counts);
  return keys.map((k) => [String(k), counts[k] || 0]);
}

function avgNums(nums) {
  if (!nums.length) return null;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}

function computePairedMetrics(rows, keyA, keyB) {
  const paired = rows.filter(
    (r) => typeof r.answers?.[keyA] === 'number' && typeof r.answers?.[keyB] === 'number'
  );
  const gearedPaired = paired.filter((r) => r.geared === true);
  const avgA = avgNums(paired.map((r) => r.answers[keyA]));
  const avgB = avgNums(paired.map((r) => r.answers[keyB]));
  const gearedAvgA = avgNums(gearedPaired.map((r) => r.answers[keyA]));
  const gearedAvgB = avgNums(gearedPaired.map((r) => r.answers[keyB]));
  return {
    pairedCount: paired.length,
    gearedPairedCount: gearedPaired.length,
    avgA,
    avgB,
    diff: avgA !== null && avgB !== null ? avgB - avgA : null,
    gearedAvgA,
    gearedAvgB,
    gearedDiff: gearedAvgA !== null && gearedAvgB !== null ? gearedAvgB - gearedAvgA : null,
  };
}

function computeIntentShift(rows) {
  const m = computePairedMetrics(rows, 'q3', 'q5');
  return {
    pairedCount: m.pairedCount,
    gearedPairedCount: m.gearedPairedCount,
    q3Avg: m.avgA,
    q5Avg: m.avgB,
    delta: m.diff,
    gearedQ3Avg: m.gearedAvgA,
    gearedQ5Avg: m.gearedAvgB,
    gearedDelta: m.gearedDiff,
  };
}

function computeBrandDiscount(rows) {
  // Q7 (stored as answers.q5) minus Q11 is the new-brand discount.
  const m = computePairedMetrics(rows, 'q11', 'q5');
  return {
    pairedCount: m.pairedCount,
    gearedPairedCount: m.gearedPairedCount,
    q7Avg: m.avgB,
    q11Avg: m.avgA,
    discount: m.diff,
    gearedQ7Avg: m.gearedAvgB,
    gearedQ11Avg: m.gearedAvgA,
    gearedDiscount: m.gearedDiff,
  };
}

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  if (!requireAdmin(req, res)) return;

  try {
    const db = await getDb();
    const [all, rawContacts, settings, archiveCount] = await Promise.all([
      db.collection(COLLECTIONS.responses)
        .find({}, { projection: { _id: 0, ipHash: 0, userAgent: 0, deviceId: 0 } })
        .sort({ startedAt: -1 })
        .toArray(),
      db.collection(COLLECTIONS.contacts)
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .toArray(),
      getSurveySettings(db),
      db.collection(COLLECTIONS.archive).countDocuments(),
    ]);

    const rows = all.filter((r) => !Array.isArray(r.flags) || !r.flags.includes('duplicate_phone'));
    const completed = rows.filter((r) => r.status === 'completed');
    const avgMin = completed.length
      ? completed.reduce((s, r) => s + (r.durationSec || 0), 0) / completed.length / 60
      : 0;
    const under60s = rows.filter((r) => Array.isArray(r.flags) && r.flags.includes('fast_under_60s')).length;
    const brandTrapCount = rows.filter((r) => Array.isArray(r.flags) && r.flags.includes('false_brand_claim')).length;
    const gearedCount = rows.filter((r) => r.geared === true).length;

    const funnel = FUNNEL_STEPS.map((s) => [
      STEP_LABELS[s] || s.toUpperCase(),
      rows.filter((r) => Array.isArray(r.reached) && r.reached.includes(s)).length,
    ]);

    const priceStats = {};
    for (const r of rows) {
      for (const t of r.q9?.trail || []) {
        const s = (priceStats[t.price] ||= { yes: 0, n: 0 });
        s.n += 1;
        if (t.answer === 'Yes') s.yes += 1;
      }
    }
    const q9 = Object.keys(priceStats)
      .map(Number)
      .sort((a, b) => a - b)
      .map((p) => ({
        price: p,
        yes: priceStats[p].yes,
        total: priceStats[p].n,
        pct: (priceStats[p].yes / priceStats[p].n) * 100,
      }));

    const timingAvg = TIMING_STEPS.map((step) => {
      const vals = rows
        .map((r) => r.timings?.[step])
        .filter((v) => typeof v === 'number' && v >= 0);
      return [
        STEP_LABELS[step] || step.toUpperCase(),
        vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) / 100) / 10 : 0,
      ];
    });

    const responseById = new Map(all.map((r) => [r.id, r]));
    const phoneCounts = {};
    for (const c of rawContacts) {
      if (c.phone) phoneCounts[c.phone] = (phoneCounts[c.phone] || 0) + 1;
    }
    const contacts = rawContacts.map((c) => {
      const resp = responseById.get(c.responseId);
      return {
        responseId: c.responseId,
        name: c.name || '',
        phone: c.phone || '',
        email: c.email || '',
        consentAt: c.consentAt || '',
        createdAt: c.createdAt || null,
        duplicatePhone: Boolean(c.phone && phoneCounts[c.phone] > 1),
        q10: resp?.answers?.q10 || '',
        q1: resp?.answers?.q1 || '',
        city: resp?.answers?.city || '',
      };
    });

    const q4Lists = rows.map((r) => toList(r.answers?.q4));
    const q4Respondents = q4Lists.filter((list) => list.length > 0).length;
    const brandsLists = rows.map((r) => toList(r.answers?.brands));
    const brandsRespondents = brandsLists.filter((list) => list.length > 0).length;
    const q12Lists = rows.map((r) => toList(r.answers?.q12));
    const q12Respondents = q12Lists.filter((list) => list.length > 0).length;

    return sendJson(res, 200, {
      summary: {
        started: rows.length,
        completed: completed.length,
        partial: rows.filter((r) => r.status === 'partial').length,
        avgMin,
        under60s,
        brandTrapCount,
        gearedCount,
        q4Respondents,
        brandsRespondents,
        q12Respondents,
        duplicatePhone: all.length - rows.length,
        totalRaw: all.length,
        contactsCount: rawContacts.length,
        archiveCount,
      },
      intentShift: computeIntentShift(rows),
      brandDiscount: computeBrandDiscount(rows),
      charts: {
        funnel,
        q4: tally(q4Lists.flat(), Q4_ORDER),
        budget: tally(rows.map((r) => r.answers?.budget), BUDGET_OPTIONS),
        brands: tally(brandsLists.flat(), BRAND_ORDER),
        q7: tally(rows.map((r) => r.answers?.q7), Q7_ORDER),
        q7b: tally(rows.map((r) => r.answers?.q7b), Q7B_ORDER),
        q8: tally(rows.map((r) => r.answers?.q8), Q8_OPTIONS),
        q9,
        q12: tally(q12Lists.flat(), Q12_OPTIONS),
        q10: tally(rows.map((r) => r.answers?.q10), Q10_OPTIONS),
        byClass: tally(rows.map((r) => r.answers?.q1), Q1_ORDER),
        byAge: tally(rows.map((r) => (r.answers?.age ? ageBand(r.answers.age) : null)), AGE_BANDS),
        byCity: tally(rows.map((r) => r.answers?.city), CITIES),
        byDevice: tally(rows.map((r) => r.device), ['phone', 'tablet', 'desktop']),
        bySrc: tally(rows.map((r) => r.src || 'direct')),
        timingAvg,
      },
      responses: all,
      contacts,
      settings,
    });
  } catch (err) {
    handleError(res, err);
  }
}
