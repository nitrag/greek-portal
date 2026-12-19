import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "./url";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __pgPool?: Pool };

function getPool(): Pool {
  if (!globalForDb.__pgPool) {
    globalForDb.__pgPool = new Pool({ connectionString: getDatabaseUrl(), max: 10 });
  }
  return globalForDb.__pgPool;
}

let _db: NodePgDatabase<typeof schema> | undefined;

/** Lazily-created drizzle instance (safe across dev hot reloads). */
export function getDb() {
  return (_db ??= drizzle(getPool(), { schema }));
}

export const db = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(real) : v;
  },
});

export type Db = NodePgDatabase<typeof schema>;
/** A db handle or a transaction handle. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };

export async function closeDb() {
  await globalForDb.__pgPool?.end();
  globalForDb.__pgPool = undefined;
  _db = undefined;
}
