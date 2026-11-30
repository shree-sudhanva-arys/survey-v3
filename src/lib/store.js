// Client-side browser state helpers (device ID, draft resume hint, completion flag).
// Survey data and settings live in MongoDB via /api/*.

const K = {
  draft: 'arys_v3_draft',
  done: 'arys_v3_done',
  device: 'arys_v3_device',
  starts: 'arys_v3_starts',
};

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function getDeviceId() {
  let id = read(K.device, null);
  if (!id) {
    id = uid();
    write(K.device, id);
  }
  return id;
}

export const getDraftId = () => read(K.draft, null);
export const setDraftId = (id) => write(K.draft, id);
export const isDone = () => !!read(K.done, null);
export const markDone = (id) => write(K.done, id);

export function clearLocalSurveyState() {
  try {
    localStorage.removeItem(K.draft);
    localStorage.removeItem(K.done);
    localStorage.removeItem(K.device);
    localStorage.removeItem(K.starts);
  } catch {
    /* ignore storage restrictions */
  }
}
