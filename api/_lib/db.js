import { MongoClient } from 'mongodb';
import { DEFAULT_SETTINGS } from '../../src/config.js';

const DEFAULT_DB_NAME = 'arys_survey_v3';

export const COLLECTIONS = {
  responses: 'responses_v3',
  contacts: 'contacts_v3',
  settings: 'settings_v3',
  archive: 'archive_v3',
  rateLimits: 'rate_limits_v3',
};

function resolveDbName(client) {
  if (process.env.MONGODB_DB) return process.env.MONGODB_DB;
  const fromUri = client.options?.dbName;
  if (fromUri && fromUri !== 'test') return fromUri;
  return DEFAULT_DB_NAME;
}

async function getClient() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    const err = new Error('MONGODB_URI environment variable is not configured.');
    err.statusCode = 500;
    throw err;
  }
  if (!globalThis._mongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
    globalThis._mongoClientPromise = client.connect().catch((err) => {
      globalThis._mongoClientPromise = null;
      throw err;
    });
  }
  return globalThis._mongoClientPromise;
}

async function ensureIndexes(db) {
  if (!globalThis._mongoIndexesPromise) {
    globalThis._mongoIndexesPromise = Promise.all([
      db.collection(COLLECTIONS.responses).createIndex({ id: 1 }, { unique: true }),
      db.collection(COLLECTIONS.responses).createIndex({ deviceId: 1, updatedAt: -1 }),
      db.collection(COLLECTIONS.responses).createIndex({ status: 1 }),
      db.collection(COLLECTIONS.contacts).createIndex({ responseId: 1 }, { unique: true }),
      db.collection(COLLECTIONS.contacts).createIndex({ phone: 1 }, { sparse: true }),
      db.collection(COLLECTIONS.rateLimits).createIndex({ key: 1, createdAt: 1 }),
      db.collection(COLLECTIONS.rateLimits).createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
    ]).catch((err) => {
      globalThis._mongoIndexesPromise = null;
      throw err;
    });
  }
  return globalThis._mongoIndexesPromise;
}

export async function getDb() {
  const client = await getClient();
  const db = client.db(resolveDbName(client));
  await ensureIndexes(db);
  return db;
}

export async function getSurveySettings(db) {
  const col = db.collection(COLLECTIONS.settings);
  const res = await col.findOneAndUpdate(
    { _id: 'survey_v3' },
    {
      $setOnInsert: {
        _id: 'survey_v3',
        ...DEFAULT_SETTINGS,
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  const doc = res?.value ?? res ?? DEFAULT_SETTINGS;
  return {
    quota: doc.quota ?? DEFAULT_SETTINGS.quota,
    paused: Boolean(doc.paused),
    q9Steps: Array.isArray(doc.q9Steps) && doc.q9Steps.length ? doc.q9Steps : DEFAULT_SETTINGS.q9Steps,
    values: { ...DEFAULT_SETTINGS.values, ...(doc.values || {}) },
  };
}

export function publicSettings(s) {
  return {
    paused: Boolean(s.paused),
    q9Steps: s.q9Steps,
    values: s.values,
  };
}
