import app from './app.js';
import { connectToDatabase } from './db/mongo.js';

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  if (process.env.MONGODB_URI?.trim()) {
    try {
      await connectToDatabase();
      console.log('Connected to MongoDB and verified indexes');
    } catch (err) {
      console.error('MongoDB startup connection failed:', err.message);
    }
  } else {
    console.warn('MONGODB_URI not set; starting server without database connection');
  }

  app.listen(PORT, () => {
    console.log(`FixMate server listening on port ${PORT}`);
  });
}

startServer();
