import app from '../src/app.js';
import { connectToDatabase } from '../src/db/mongo.js';

export default async function handler(req, res) {
  if (process.env.MONGODB_URI?.trim()) {
    await connectToDatabase();
  }
  return app(req, res);
}
