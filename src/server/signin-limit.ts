import { sql } from "drizzle-orm";
import { getDb } from "@/db";

const WINDOW_SECONDS = 10 * 60;
// Env overrides exist so the e2e suite (one address signing in over and over) is not throttled.
const num = (v: string | undefined, d: number) => (v && Number(v) > 0 ? Number(v) : d);
const EMAIL_MAX = () => num(process.env.SIGNIN_LIMIT_EMAIL, 3);
const IP_MAX = () => num(process.env.SIGNIN_LIMIT_IP, 20);

/** Count one hit on `key` in a fixed window; returns the new count and seconds until the window resets. */
async function hit(key: string): Promise<{ count: number; resetIn: number }> {
  const res = await getDb().execute<{ count: number; reset_in: number }>(sql`
    INSERT INTO signin_rate_limits AS r (key, count, window_start) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN r.window_start < now() - make_interval(secs => ${WINDOW_SECONDS}) THEN 1 ELSE r.count + 1 END,
      window_start = CASE WHEN r.window_start < now() - make_interval(secs => ${WINDOW_SECONDS}) THEN now() ELSE r.window_start END
    RETURNING r.count, ceil(extract(epoch FROM (r.window_start + make_interval(secs => ${WINDOW_SECONDS}) - now())))::int AS reset_in`);
  const row = res.rows[0]!;
  return { count: Number(row.count), resetIn: Math.max(1, Number(row.reset_in)) };
}

/** Throttle sign-in emails: 3 per 10 minutes per address, 20 per 10 minutes per IP. */
export async function checkSignInLimit(email: string, ip: string): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  const [e, i] = [await hit(`email:${email}`), await hit(`ip:${ip}`)];
  const over = [e.count > EMAIL_MAX() ? e.resetIn : 0, i.count > IP_MAX() ? i.resetIn : 0];
  const wait = Math.max(...over);
  return wait ? { ok: false, retryAfterSeconds: wait } : { ok: true };
}
