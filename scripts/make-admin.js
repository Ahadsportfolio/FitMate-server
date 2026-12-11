import 'dotenv/config';
import { MongoClient } from 'mongodb';

async function main() {
  const rawEmail = process.argv[2];
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

  if (!email) {
    console.error('Usage: node scripts/make-admin.js <email>');
    process.exitCode = 1;
    return;
  }

  const uri = process.env.MONGODB_URI?.trim();
  const dbName = process.env.DB_NAME?.trim();

  if (!uri || !dbName) {
    console.error('Error: MONGODB_URI and DB_NAME must be set in .env');
    process.exitCode = 1;
    return;
  }

  const client = new MongoClient(uri, { maxPoolSize: 3 });

  try {
    await client.connect();
    const db = client.db(dbName);
    const users = db.collection('user');

    const user = await users.findOne(
      { email },
      { projection: { _id: 1, email: 1, name: 1, role: 1 } }
    );

    if (!user) {
      console.error(`Error: User not found in "${dbName}.user" for email "${email}".`);
      process.exitCode = 1;
      return;
    }

    const previousRole = user.role || 'customer';
    await users.updateOne(
      { _id: user._id },
      { $set: { role: 'admin' } }
    );

    const updated = await users.findOne(
      { _id: user._id },
      { projection: { _id: 1, email: 1, name: 1, role: 1 } }
    );

    console.log(
      `Updated user ${updated.email} in database "${dbName}": role "${previousRole}" -> "${updated.role}".`
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Failed to promote user to admin:', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
