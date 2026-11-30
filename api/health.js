import { getDb } from './_lib/db.js';
import { sendJson, methodGuard, handleError } from './_lib/http.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    sendJson(res, 200, {
      ok: true,
      db: db.databaseName,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    handleError(res, err);
  }
}
