// The last step of a nightly job: remembers when it last went through. The alarm
// (lib/alarm, JOBS) tells the owner when that was too long ago.
//
//   node src/scripts/mark-done.mjs comparisons
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });
import { JOBS } from '../lib/alarm.ts';

const { default: prisma } = await import('../lib/prisma.ts');
const { withDbRetry } = await import('./lib/ingest-offers.mjs');

const job = process.argv[2];
if (!Object.hasOwn(JOBS, job ?? '')) throw new Error(`unknown job «${job}», one of: ${Object.keys(JOBS).join(', ')}`);
const key = `done.${job}`;
const value = new Date().toISOString();
await withDbRetry(`mark ${job}`, () => prisma.scraperState.upsert({ where: { key }, update: { value }, create: { key, value } }));
console.log(`${key} = ${value}`);
await prisma.$disconnect();
