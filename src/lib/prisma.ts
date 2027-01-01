import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { retryNoConnection } from './db-retry.ts';
import { dbSsl } from './db-ssl.ts';
import { closeBeforeSleep } from './pool-sleep.ts';
import { ListClient } from './sql-lists.ts';

// Supabase's pooler serves the whole project with 15 database connections, and
// a pg.Pool opens up to 10 on its own: two busy processes (a night import and a
// recompute, or two server instances) could take all of them, and everyone else
// failed with ECHECKOUTTIMEOUT (12-17 and 12-20 nights). With a small pool a
// busy process waits for its own connections instead.
const MAX_CONNECTIONS = Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 5 : 3);
// A web server lets go of a connection after this much rest (lib/pool-sleep). Short: it stays
// awake for that long, on the free plan's time, and a new connection costs it about 15 ms.
const IDLE_MS = 300;

const prismaClientSingleton = () => {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: MAX_CONNECTIONS,
    ssl: dbSsl(),
    Client: ListClient,
    ...(process.env.VERCEL ? { idleTimeoutMillis: IDLE_MS } : {}),
  });
  if (process.env.VERCEL) closeBeforeSleep(pool, IDLE_MS);
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  // Scripts and importers wait for a free connection, minutes if they must; a page
  // asks twice more within about a second (lib/db-retry).
  const page = Boolean(process.env.VERCEL || process.env.NEXT_RUNTIME);
  return client.$extends({
    query: {
      $allOperations: ({ model, operation, args, query }) =>
        retryNoConnection(model ? `${model}.${operation}` : operation, () => query(args), undefined, page),
    },
  }) as unknown as PrismaClient;
};

declare global {
  var prisma: undefined | ReturnType<typeof prismaClientSingleton>;
}

const prisma = globalThis.prisma ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== 'production') globalThis.prisma = prisma;
