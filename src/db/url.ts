/**
 * Postgres connection URL. Never log the result.
 *
 * 1. `DB_DSN` — a full connection string (remote server, Supabase, RDS, …). Required in production.
 * 2. Otherwise, outside production only: built from `POSTGRES_*` (the local docker-compose database).
 */
export function getDatabaseUrl(): string {
  if (process.env.DB_DSN) return process.env.DB_DSN;
  // `next build` imports route modules (auth builds its db handle at import time). Creating a pg Pool does not
  // connect, so give the build a placeholder; anything that actually queries during the build fails loudly.
  if (process.env.NEXT_PHASE === "phase-production-build") return "postgres://build-placeholder.invalid/none";
  if (process.env.NODE_ENV === "production") {
    throw new Error("DB_DSN is not set (required in production)");
  }
  return localDatabaseUrl();
}

/** The local docker database from `POSTGRES_*`, ignoring `DB_DSN`. */
export function localDatabaseUrl(): string {
  const { POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB } = process.env;
  if (!POSTGRES_USER || !POSTGRES_DB) {
    throw new Error("Database env not configured (set DB_DSN, or POSTGRES_* for local development)");
  }
  const host = process.env.POSTGRES_HOST || "localhost";
  const port = process.env.POSTGRES_PORT || "5432";
  const auth = `${encodeURIComponent(POSTGRES_USER)}:${encodeURIComponent(POSTGRES_PASSWORD ?? "")}`;
  return `postgres://${auth}@${host}:${port}/${encodeURIComponent(POSTGRES_DB)}`;
}
