import { COLLECTIONS, getDb } from '../_lib/db.js';
import { requireAdmin } from '../_lib/auth.js';
import { sendJson, methodGuard, handleError } from '../_lib/http.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  if (!requireAdmin(req, res)) return;

  try {
    const db = await getDb();
    const responsesCol = db.collection(COLLECTIONS.responses);
    const archiveCol = db.collection(COLLECTIONS.archive);

    const liveDocs = await responsesCol.find({}).toArray();
    if (liveDocs.length > 0) {
      const stamp = new Date().toISOString();
      const ids = liveDocs.map((d) => d._id);
      const toArchive = liveDocs.map(({ _id, ...rest }) => ({ ...rest, archivedAt: stamp }));
      await archiveCol.insertMany(toArchive);
      await responsesCol.deleteMany({ _id: { $in: ids } });
    }

    const archiveCount = await archiveCol.countDocuments();
    return sendJson(res, 200, { ok: true, archived: liveDocs.length, archiveCount });
  } catch (err) {
    handleError(res, err);
  }
}
