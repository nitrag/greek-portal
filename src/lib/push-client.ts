import { subscribePushAction } from "@/app/(app)/profile/actions";
import { PUSH_PROMPT_COOKIE } from "@/lib/push";
import { registerServiceWorker, urlBase64ToUint8Array } from "@/lib/standalone";

export type EnableResult = { ok: true } | { ok: false; denied: boolean; error: string | null };


const DAY = 24 * 3600;

/** Hide the banner on this device: 14 days after "Not now", a year after turning push off on purpose. */
export function hidePushPrompt(why: "later" | "off") {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${PUSH_PROMPT_COOKIE}=${why}; max-age=${(why === "later" ? 14 : 365) * DAY}; path=/; samesite=lax${secure}`;
}

function clearPushPrompt() {
  document.cookie = `${PUSH_PROMPT_COOKIE}=; max-age=0; path=/`;
}

/**
 * Ask for notification permission and save this device's subscription. Call it only from a tap: iOS ignores a
 * permission request that isn't a direct response to one.
 */
export async function enablePush(vapidKey: string): Promise<EnableResult> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { ok: false, denied: permission === "denied", error: null };
    const reg = await registerServiceWorker();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }));
    const r = await subscribePushAction(JSON.parse(JSON.stringify(sub)));
    if (!r.ok) {
      await sub.unsubscribe().catch(() => {});
      return { ok: false, denied: false, error: r.error };
    }
    localStorage.setItem("push-endpoint", sub.endpoint);
    clearPushPrompt();
    return { ok: true };
  } catch {
    return { ok: false, denied: false, error: "Couldn't turn on push notifications on this device." };
  }
}
