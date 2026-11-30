import { methodGuard, sendJson, handleError } from '../_lib/http.js';
import { clearAdminCookie } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  try {
    clearAdminCookie(req, res);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    handleError(res, err);
  }
}
