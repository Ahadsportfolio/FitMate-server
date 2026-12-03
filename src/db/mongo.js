import { MongoClient } from 'mongodb';
import { ApiError } from '../middlewares/errorHandler.js';

const globalCache = globalThis.__fixmateMongo ?? {
  clientPromise: null,
  indexesPromise: null,
};

globalThis.__fixmateMongo = globalCache;

/**
 * Creates all required indexes from SPEC §3 once per cold start.
 * @param {import('mongodb').Db} db
 */
export async function ensureIndexes(db) {
  await Promise.all([
    db.collection('payments').createIndex({ stripeSessionId: 1 }, { unique: true }),
    db.collection('payments').createIndex({ bookingId: 1 }, { unique: true }),
    db.collection('services').createIndex({ approvalStatus: 1, isAvailable: 1, createdAt: -1 }),
    db.collection('services').createIndex({ technicianEmail: 1 }),
    db.collection('bookings').createIndex({ customerEmail: 1 }),
    db.collection('bookings').createIndex({ technicianEmail: 1 }),
    db.collection('bookings').createIndex({ serviceId: 1, customerEmail: 1, status: 1 }),
  ]);
}

/**
 * Returns a cached MongoClient and Db instance, creating SPEC §3 indexes once.
 */
export async function connectToDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new ApiError(500, 'Database configuration missing: MONGODB_URI is not set');
  }

  if (!globalCache.clientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
    });
    globalCache.clientPromise = client.connect().catch((err) => {
      globalCache.clientPromise = null;
      throw err;
    });
  }

  const client = await globalCache.clientPromise;
  const dbName = process.env.DB_NAME?.trim() || 'fixmate';
  const db = client.db(dbName);

  if (!globalCache.indexesPromise) {
    globalCache.indexesPromise = ensureIndexes(db).catch((err) => {
      globalCache.indexesPromise = null;
      throw err;
    });
  }

  await globalCache.indexesPromise;
  return { client, db };
}

/**
 * Returns the cached MongoDB database handle.
 */
export async function getDb() {
  const { db } = await connectToDatabase();
  return db;
}

/**
 * Returns typed-by-convention handles for FixMate's 4 MongoDB collections.
 */
export async function getCollections() {
  const db = await getDb();
  return {
    users: db.collection('user'),
    services: db.collection('services'),
    bookings: db.collection('bookings'),
    payments: db.collection('payments'),
  };
}
