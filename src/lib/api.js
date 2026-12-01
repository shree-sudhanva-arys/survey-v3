// Backend API client for Survey V3 (Vercel Serverless Functions + MongoDB)
import { download } from './util.js';

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error || 'request_failed';
    throw err;
  }
  if (!data || typeof data !== 'object') {
    const err = new Error('API returned an invalid response (expected JSON).');
    err.status = res.status;
    err.code = 'invalid_response';
    throw err;
  }
  return data;
}

export async function initSurvey(deviceId, draftId) {
  const params = new URLSearchParams();
  if (deviceId) params.set('deviceId', deviceId);
  if (draftId) params.set('draftId', draftId);
  return request(`/api/survey/init?${params.toString()}`, { method: 'GET' });
}

export async function startSurvey({ deviceId, src, device, website }) {
  return request('/api/survey/start', {
    method: 'POST',
    body: JSON.stringify({ deviceId, src, device, website }),
  });
}

// Coalescing sequential queue for partial saves so rapid updates never arrive out of order.
let queueTail = Promise.resolve();
let pendingSave = null;
let debounceTimer = null;

function mergePatch(prev = {}, next = {}) {
  const out = { ...prev, ...next };
  if (prev.answers || next.answers) {
    out.answers = { ...(prev.answers || {}), ...(next.answers || {}) };
    if (out.answers.q7 && out.answers.q7 !== 'petrol') {
      delete out.answers.q7b;
    }
    if (Array.isArray(out.answers.brands) && !out.answers.brands.includes('Other')) {
      delete out.answers.brandsOther;
    }
  }
  if (prev.orders || next.orders) {
    out.orders = { ...(prev.orders || {}), ...(next.orders || {}) };
  }
  if (prev.timings || next.timings) {
    out.timings = { ...(prev.timings || {}), ...(next.timings || {}) };
  }
  if (prev.reached || next.reached) {
    out.reached = Array.from(new Set([...(prev.reached || []), ...(next.reached || [])]));
  }
  return out;
}

export function flushProgress() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (!pendingSave) return queueTail;

  const job = pendingSave;
  pendingSave = null;

  queueTail = queueTail
    .then(() =>
      request('/api/survey/progress', {
        method: 'PATCH',
        keepalive: true,
        body: JSON.stringify(job),
      })
    )
    .catch((err) => {
      console.warn('Progress save failed:', err.message);
    });

  return queueTail;
}

export function queueProgress({ id, deviceId, website, patch }, immediate = false) {
  if (!id || !deviceId || website) return Promise.resolve();

  if (pendingSave && pendingSave.id === id) {
    pendingSave.patch = mergePatch(pendingSave.patch, patch);
  } else {
    pendingSave = { id, deviceId, website: '', patch };
  }

  if (immediate) {
    return flushProgress();
  }

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    flushProgress();
  }, 350);
  return queueTail;
}

export async function completeSurvey({ id, deviceId, website, patch, contact }) {
  await flushProgress();
  return request('/api/survey/complete', {
    method: 'POST',
    body: JSON.stringify({ id, deviceId, website, patch, contact }),
  });
}

export async function resetSurvey(deviceId) {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  pendingSave = null;
  await queueTail.catch(() => {});
  return request('/api/survey/reset', {
    method: 'POST',
    body: JSON.stringify({ deviceId }),
  });
}

// Admin API methods
export async function adminLogin(passcode) {
  return request('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export async function adminLogout() {
  return request('/api/admin/logout', { method: 'POST' });
}

export async function fetchAdminDashboard() {
  return request('/api/admin/dashboard', { method: 'GET' });
}

export async function saveAdminSettings(settings) {
  return request('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function archiveAdminResponses() {
  return request('/api/admin/archive', { method: 'POST' });
}

export async function downloadAdminCsv(type) {
  const res = await fetch(`/api/admin/export?type=${encodeURIComponent(type)}`, {
    method: 'GET',
  });
  if (!res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const err = new Error(data?.message || `Export failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error || 'export_failed';
    throw err;
  }
  const csv = await res.text();
  const filename = type === 'contacts' ? 'arys-v3-contacts.csv' : 'arys-v3-answers.csv';
  download(filename, csv);
}
