import { methodGuard, readJson, sendJson, handleError } from '../_lib/http.js';
import { createSessionToken, setAdminCookie, verifyPasscode } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  try {
    const body = await readJson(req);
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!verifyPasscode(passcode)) {
      return sendJson(res, 401, { error: 'invalid_passcode', message: 'Incorrect passcode.' });
    }

    const token = createSessionToken();
    setAdminCookie(req, res, token);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    handleError(res, err);
  }
}
