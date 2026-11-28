/**
 * Zero-setup local demo: starts an in-memory MongoDB, loads the synthetic demo
 * dataset and runs the API. Data is lost when the process stops.
 *   npm run dev:memory
 */
import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('teamup_ai');
process.env.JWT_SECRET ||= crypto.randomBytes(48).toString('hex');
console.log('[dev-memory] in-memory MongoDB started (data is NOT persisted)');

const { connectDatabase } = await import('../src/config/db.js');
const { seedDemoData } = await import('../src/seed/demoData.js');
await connectDatabase();
const { login } = await seedDemoData();
console.log(`[dev-memory] demo login → ${login.email} / ${login.password}`);

await import('../src/server.js');

const stop = async () => {
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
