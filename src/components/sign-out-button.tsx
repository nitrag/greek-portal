"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { pushSupported } from "@/lib/standalone";
import { unsubscribePushAction } from "@/app/(app)/profile/actions";

/** Stop push on this device before signing out, so a shared device stops getting someone else's notifications. */
async function dropPush() {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await unsubscribePushAction(sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => {});
  localStorage.removeItem("push-endpoint");
}

export function SignOutButton({ className = "btn-ghost" }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      className={className}
      onClick={async () => {
        await dropPush().catch(() => {});
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
