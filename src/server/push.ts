import webpush, { WebPushError } from "web-push";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { isPushEndpointAllowed } from "@/lib/push";

/** At most this many devices per member; subscribing another drops the oldest. */
export const MAX_DEVICES = 10;
/** A subscription that fails this many times in a row (other than 404/410, which delete it at once) is removed. */
const MAX_FAILURES = 5;

/** Push needs a VAPID key pair (`npx web-push generate-vapid-keys`). Without it, push is off and email is used. */
export function pushConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Server-rendered to the client (not NEXT_PUBLIC_) so self-hosters can rotate keys without a rebuild. */
export function vapidPublicKey(): string | null {
  return pushConfigured() ? process.env.VAPID_PUBLIC_KEY! : null;
}

let vapidSet = false;
function ensureVapid() {
  if (vapidSet) return;
  const subject = process.env.VAPID_SUBJECT || `mailto:${(process.env.MAIL_FROM || "no-reply@localhost").replace(/^.*<|>.*$/g, "")}`;
  // Apple refuses (403 BadJwtToken) a contact on localhost or a reserved test domain
  if (/[@/](localhost|[^>]*\.(test|local|localhost|invalid))\b/i.test(subject)) {
    console.warn(`push: VAPID subject "${subject}" will be rejected by Apple; set VAPID_SUBJECT to a real mailto: or https: contact`);
  }
  webpush.setVapidDetails(subject, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  vapidSet = true;
}

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2000).refine(isPushEndpointAllowed, "Unsupported push service."),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

/** Store (or move to this member) a browser's push subscription. */
export async function savePushSubscription(memberId: string, raw: unknown, userAgent: string | null): Promise<void> {
  const sub = pushSubscriptionSchema.parse(raw);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .insert(pushSubscriptions)
      .values({ memberId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        // a shared device that signs in as someone else now belongs to them
        set: { memberId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null, failureCount: 0 },
      });
    const rows = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.memberId, memberId))
      .orderBy(asc(pushSubscriptions.createdAt));
    const extra = rows.slice(0, Math.max(0, rows.length - MAX_DEVICES)).map((r) => r.id);
    if (extra.length) await tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, extra));
  });
}

export async function removePushSubscription(memberId: string, endpoint: string): Promise<void> {
  await getDb()
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.memberId, memberId), eq(pushSubscriptions.endpoint, String(endpoint))));
}

export async function countPushDevices(memberId: string): Promise<number> {
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(pushSubscriptions).where(eq(pushSubscriptions.memberId, memberId));
  return r?.n ?? 0;
}

/** Members (of `memberIds`) with at least one stored subscription. Empty when push isn't configured. */
export async function membersWithPush(memberIds: string[]): Promise<Set<string>> {
  if (!pushConfigured() || !memberIds.length) return new Set();
  const out = new Set<string>();
  const ids = [...new Set(memberIds)];
  for (let n = 0; n < ids.length; n += 1000) {
    const rows = await getDb()
      .selectDistinct({ memberId: pushSubscriptions.memberId })
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.memberId, ids.slice(n, n + 1000)));
    for (const r of rows) out.add(r.memberId);
  }
  return out;
}

export type PushPayload = {
  title: string;
  body: string;
  /** opened on tap */
  url: string;
  /** notifications with the same tag replace each other (one per thread, photo or event) */
  tag: string;
  /** home screen badge (unread notification count) */
  badge?: number;
};

/**
 * Send to every device of a member. 404/410 deletes the subscription; other errors count up and prune it after
 * repeated failures. Never throws. Returns whether at least one device accepted it.
 */
export async function sendPush(memberId: string, payload: PushPayload, opts: { urgency?: "normal" | "high" } = {}): Promise<boolean> {
  if (!pushConfigured()) return false;
  try {
    ensureVapid();
    const db = getDb();
    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.memberId, memberId));
    const body = JSON.stringify(payload);
    const results = await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
            TTL: 24 * 3600,
            urgency: opts.urgency ?? "normal",
            topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
          });
          await db.update(pushSubscriptions).set({ lastUsedAt: new Date(), failureCount: 0 }).where(eq(pushSubscriptions.id, s.id));
          return true;
        } catch (e) {
          const status = e instanceof WebPushError ? e.statusCode : 0;
          if (status === 404 || status === 410 || s.failureCount + 1 >= MAX_FAILURES) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
          } else {
            await db.update(pushSubscriptions).set({ failureCount: s.failureCount + 1 }).where(eq(pushSubscriptions.id, s.id));
          }
          if (status !== 404 && status !== 410) {
            // the push service's reason, e.g. Apple's {"reason":"BadJwtToken"}
            const reason = e instanceof WebPushError ? String(e.body ?? "").slice(0, 200) : "";
            console.error("push failed", status || (e instanceof Error ? e.message : e), reason);
          }
          return false;
        }
      }),
    );
    return results.some(Boolean);
  } catch (e) {
    console.error("push failed", e);
    return false;
  }
}
