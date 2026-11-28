/**
 * Development/demo seed. Usage:
 *   npm run seed            → (re)create synthetic demo data
 *   npm run seed -- --reset → remove synthetic demo data only
 * Refuses to run when NODE_ENV=production unless ALLOW_DEMO_SEED=true.
 * Real (non-synthetic) users are never modified.
 */
import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { removeDemoData, seedDemoData } from '../src/seed/demoData.js';

if (env.isProduction && process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to seed in production. Set ALLOW_DEMO_SEED=true to load the labelled demo dataset.');
  process.exit(1);
}

await connectDatabase();
try {
  if (process.argv.includes('--reset')) {
    const removed = await removeDemoData();
    console.log(`Removed synthetic demo data: ${removed.users} users, ${removed.teams} teams.`);
  } else {
    const result = await seedDemoData();
    console.log(`Seeded ${result.users} synthetic demo students (all labelled "Demo").`);
    console.log(`Demo login → email: ${result.login.email}  password: ${result.login.password}`);
  }
} finally {
  await disconnectDatabase();
}
