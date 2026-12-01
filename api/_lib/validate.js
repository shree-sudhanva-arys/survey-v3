import {
  STEPS, Q1_OPTIONS, CITIES, Q4_OPTIONS, Q4_LAST,
  BUDGET_OPTIONS, BRAND_OPTIONS, BRAND_OTHER, BRAND_NONE,
  Q7_OPTIONS, Q7_LAST, Q7B_OPTIONS, Q8_OPTIONS, Q12_OPTIONS, Q10_OPTIONS,
} from '../../src/config.js';

export const WEEK_MS = 7 * 24 * 3600 * 1000;

const Q1_IDS = new Set(Q1_OPTIONS.map((o) => o.id));
const Q4_IDS = new Set([...Q4_OPTIONS, Q4_LAST]);
const BUDGET_IDS = new Set(BUDGET_OPTIONS);
const BRAND_IDS = new Set([...BRAND_OPTIONS, BRAND_OTHER, BRAND_NONE]);
const Q7_IDS = new Set([...Q7_OPTIONS.map((o) => o.id), Q7_LAST.id]);
const Q7B_IDS = new Set(Q7B_OPTIONS.map((o) => o.id));
const Q8_IDS = new Set(Q8_OPTIONS);
const Q12_IDS = new Set(Q12_OPTIONS);
const Q10_IDS = new Set(Q10_OPTIONS);
const CITY_IDS = new Set(['', ...CITIES]);
const STEP_IDS = new Set(STEPS);
const CLS_IDS = new Set(['under150', '150-200', '200-350', '350plus']);
const ORDER_KEYS = new Set(['q4', 'brands', 'q7', 'q8', 'q12']);

function dedupAllowed(raw, allowedSet) {
  const rawList = Array.isArray(raw)
    ? raw
    : (typeof raw === 'string' && raw ? [raw] : []);
  const dedup = [];
  for (const item of rawList) {
    if (typeof item === 'string' && allowedSet.has(item) && !dedup.includes(item)) {
      dedup.push(item);
    }
  }
  return dedup;
}

export function cleanStr(v, max = 120) {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

export function sanitizeDeviceType(v) {
  return v === 'phone' || v === 'tablet' || v === 'desktop' ? v : 'desktop';
}

export function sanitizeAnswers(incoming, base = {}, allowOpenTextOnly = false) {
  if (!incoming || typeof incoming !== 'object') return base;
  const next = { ...base };

  if (allowOpenTextOnly) {
    if (typeof incoming.openText === 'string') {
      next.openText = incoming.openText.trim().slice(0, 2000);
    }
    return next;
  }

  if (typeof incoming.q1 === 'string' && Q1_IDS.has(incoming.q1)) next.q1 = incoming.q1;
  if (incoming.age !== undefined) {
    if (incoming.age === '' || incoming.age === null) {
      next.age = '';
    } else {
      const n = Number(incoming.age);
      if (Number.isInteger(n) && n >= 16 && n <= 80) next.age = n;
      else if (typeof incoming.age === 'string' && /^\d{1,2}$/.test(incoming.age)) next.age = incoming.age;
    }
  }
  if (typeof incoming.city === 'string' && CITY_IDS.has(incoming.city)) next.city = incoming.city;
  if (incoming.q3 !== undefined) {
    const n = Number(incoming.q3);
    if (Number.isInteger(n) && n >= 0 && n <= 10) next.q3 = n;
  }
  if (incoming.q4 !== undefined) {
    const dedup = dedupAllowed(incoming.q4, Q4_IDS);
    if (dedup.length === 1 && dedup[0] === Q4_LAST) {
      next.q4 = [Q4_LAST];
    } else {
      next.q4 = dedup.filter((x) => x !== Q4_LAST).slice(0, 3);
    }
  }
  if (typeof incoming.budget === 'string' && BUDGET_IDS.has(incoming.budget)) {
    next.budget = incoming.budget;
  }
  if (incoming.brands !== undefined) {
    const dedup = dedupAllowed(incoming.brands, BRAND_IDS);
    if (dedup.length === 1 && dedup[0] === BRAND_NONE) {
      next.brands = [BRAND_NONE];
    } else {
      next.brands = dedup.filter((x) => x !== BRAND_NONE);
    }
    if (!next.brands.includes(BRAND_OTHER)) {
      delete next.brandsOther;
    }
  }
  if (typeof incoming.brandsOther === 'string') {
    if (Array.isArray(next.brands) && next.brands.includes(BRAND_OTHER)) {
      const cleaned = cleanStr(incoming.brandsOther, 120);
      if (cleaned) next.brandsOther = cleaned;
      else delete next.brandsOther;
    } else {
      delete next.brandsOther;
    }
  }
  if (incoming.q5 !== undefined) {
    const n = Number(incoming.q5);
    if (Number.isInteger(n) && n >= 0 && n <= 10) next.q5 = n;
  }
  if (typeof incoming.q7 === 'string' && Q7_IDS.has(incoming.q7)) {
    next.q7 = incoming.q7;
    if (incoming.q7 !== 'petrol') delete next.q7b;
  }
  if (next.q7 === 'petrol' && typeof incoming.q7b === 'string' && Q7B_IDS.has(incoming.q7b)) {
    next.q7b = incoming.q7b;
  }
  if (typeof incoming.q8 === 'string' && Q8_IDS.has(incoming.q8)) next.q8 = incoming.q8;
  if (incoming.q11 !== undefined) {
    const n = Number(incoming.q11);
    if (Number.isInteger(n) && n >= 0 && n <= 10) next.q11 = n;
  }
  if (incoming.q12 !== undefined) {
    next.q12 = dedupAllowed(incoming.q12, Q12_IDS).slice(0, 3);
  }
  if (typeof incoming.q10 === 'string' && Q10_IDS.has(incoming.q10)) next.q10 = incoming.q10;
  if (typeof incoming.openText === 'string') {
    next.openText = incoming.openText.trim().slice(0, 2000);
  }

  return next;
}

export function sanitizeQ9(incoming, base = { start: null, trail: [] }) {
  if (!incoming || typeof incoming !== 'object') return base;
  const start = incoming.start === null || (typeof incoming.start === 'number' && Number.isFinite(incoming.start))
    ? incoming.start
    : base.start;
  const trail = Array.isArray(incoming.trail)
    ? incoming.trail
        .slice(0, 10)
        .filter((t) => t && typeof t.price === 'number' && Number.isFinite(t.price) && (t.answer === 'Yes' || t.answer === 'No'))
        .map((t) => ({ price: t.price, answer: t.answer }))
    : base.trail;
  return { start, trail };
}

export function sanitizeOrders(incoming, base = {}) {
  if (!incoming || typeof incoming !== 'object') return base;
  const next = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    if (!ORDER_KEYS.has(k) || !Array.isArray(v)) continue;
    next[k] = v.slice(0, 20).map((item) => cleanStr(String(item), 120));
  }
  return next;
}

export function sanitizeTimings(incoming, base = {}) {
  if (!incoming || typeof incoming !== 'object') return base;
  const next = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    if (!STEP_IDS.has(k)) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0 && n <= 86400000) {
      next[k] = Math.round(n);
    }
  }
  return next;
}

export function buildProgressUpdate(patch, currentDoc) {
  const isCompleted = currentDoc.status === 'completed';
  if (isCompleted) {
    const answers = sanitizeAnswers(patch.answers, currentDoc.answers || {}, true);
    const timings = sanitizeTimings(patch.timings, currentDoc.timings || {});
    return {
      answers,
      timings,
      updatedAt: Date.now(),
    };
  }

  const update = { updatedAt: Date.now() };
  if (patch.status === 'started' || patch.status === 'partial') {
    update.status = patch.status;
  }
  if (typeof patch.step === 'string' && STEP_IDS.has(patch.step) && patch.step !== 'thanks') {
    update.step = patch.step;
  }
  if (Array.isArray(patch.reached)) {
    const merged = new Set([...(currentDoc.reached || []), ...patch.reached.filter((s) => STEP_IDS.has(s))]);
    update.reached = Array.from(merged);
  }
  if (patch.answers) {
    update.answers = sanitizeAnswers(patch.answers, currentDoc.answers || {}, false);
    if (update.answers.q1) {
      const opt = Q1_OPTIONS.find((x) => x.id === update.answers.q1);
      if (opt) {
        update.geared = opt.geared;
        update.cls = opt.cls;
      }
    }
  }
  if (typeof patch.geared === 'boolean' || patch.geared === null) {
    if (update.geared === undefined) update.geared = patch.geared;
  }
  if (typeof patch.cls === 'string' && CLS_IDS.has(patch.cls)) {
    if (update.cls === undefined) update.cls = patch.cls;
  }
  if (patch.q9) {
    update.q9 = sanitizeQ9(patch.q9, currentDoc.q9);
  }
  if (patch.orders) {
    update.orders = sanitizeOrders(patch.orders, currentDoc.orders);
  }
  if (patch.timings) {
    update.timings = sanitizeTimings(patch.timings, currentDoc.timings);
  }
  return update;
}

export function sanitizeContact(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanStr(raw.name, 120);
  const rawPhone = cleanStr(raw.phone, 30);
  const digits = rawPhone.replace(/\D/g, '').slice(-10);
  const email = cleanStr(raw.email, 160);
  const any = Boolean(name || rawPhone || email);
  if (!any) return null;

  if (rawPhone && digits.length !== 10) {
    const err = new Error('Enter a 10-digit phone number.');
    err.statusCode = 400;
    err.code = 'invalid_phone';
    throw err;
  }
  if (email && !/^\S+@\S+\.\S+$/.test(email)) {
    const err = new Error('Enter a valid email.');
    err.statusCode = 400;
    err.code = 'invalid_email';
    throw err;
  }
  if (!raw.consentAt) {
    const err = new Error('Consent timestamp is required when contact details are provided.');
    err.statusCode = 400;
    err.code = 'consent_required';
    throw err;
  }

  return {
    name,
    phone: rawPhone ? digits : '',
    email,
    consentAt: typeof raw.consentAt === 'string' ? raw.consentAt : new Date().toISOString(),
  };
}
