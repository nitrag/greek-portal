"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createThread,
  createUploadSlots,
  deleteThread,
  DiscussionError,
  editPost,
  markAllNotificationsRead,
  reply,
  requireCaller,
  setPostHidden,
  setThreadHidden,
  setThreadLocked,
  setThreadPinned,
  setThreadSubscription,
  toggleReaction,
} from "@/server/discussion";
import type { FileMeta } from "@/lib/attachments";
import type { UploadSlot } from "@/server/discussion";
import type { ActionResult } from "@/server/members";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const strs = (fd: FormData, k: string) => fd.getAll(k).map(String).filter(Boolean);

async function guard(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof DiscussionError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function createThreadAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const c = await requireCaller();
  let threadId: string | undefined;
  const r = await guard(async () => {
    ({ threadId } = await createThread(c, {
      channelSlug: z.string().parse(str(fd, "channel")),
      title: str(fd, "title"),
      body: str(fd, "body"),
      type: str(fd, "type") || undefined,
      visibility: str(fd, "visibility") || undefined,
      pinned: fd.get("pinned") === "on",
      isOfficial: fd.get("isOfficial") === "on",
      attachmentIds: strs(fd, "attachmentId"),
    }));
  });
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/t/${threadId}`);
}

export async function replyAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const c = await requireCaller();
  const r = await guard(async () => {
    await reply(c, { threadId: str(fd, "threadId"), body: str(fd, "body"), parentPostId: str(fd, "parentPostId") || null,
      attachmentIds: strs(fd, "attachmentId"),
    });
  });
  if (r.ok) revalidatePath(`/t/${str(fd, "threadId")}`);
  return r;
}

export async function editPostAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const c = await requireCaller();
  const r = await guard(async () => {
    await editPost(c, str(fd, "postId"), { body: str(fd, "body"), title: fd.has("title") ? str(fd, "title") : undefined,
      attachmentIds: strs(fd, "attachmentId"),
      removeAttachmentIds: strs(fd, "removeAttachmentId"),
    });
  });
  if (r.ok) revalidatePath(`/t/${str(fd, "threadId")}`);
  return r;
}

export async function reactAction(fd: FormData) {
  const c = await requireCaller();
  await guard(() => toggleReaction(c, str(fd, "postId"), str(fd, "emoji")));
  revalidatePath(`/t/${str(fd, "threadId")}`);
}

/** Officer moderation: one form action, dispatching on `op`. Errors surface via the error boundary. */
export async function moderateAction(fd: FormData) {
  const c = await requireCaller();
  const threadId = str(fd, "threadId");
  const reason = str(fd, "reason");
  switch (str(fd, "op")) {
    case "hide-thread": await setThreadHidden(c, threadId, true, reason); break;
    case "unhide-thread": await setThreadHidden(c, threadId, false); break;
    case "hide-post": await setPostHidden(c, str(fd, "postId"), true, reason); break;
    case "unhide-post": await setPostHidden(c, str(fd, "postId"), false); break;
    case "lock": await setThreadLocked(c, threadId, true); break;
    case "unlock": await setThreadLocked(c, threadId, false); break;
    case "pin": await setThreadPinned(c, threadId, true); break;
    case "unpin": await setThreadPinned(c, threadId, false); break;
    default: return;
  }
  revalidatePath("/", "layout");
}

/** Officer permanent delete. Needs both acknowledgements from the confirm dialog; lands on the channel. */
export async function deleteThreadAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const c = await requireCaller();
  let channelSlug = "";
  const r = await guard(async () => {
    ({ channelSlug } = await deleteThread(c, str(fd, "threadId"), {
      acknowledged: fd.get("acknowledge") === "on",
      confirmWord: str(fd, "confirmWord"),
    }));
  });
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/c/${channelSlug}?deleted=1`);
}

/** Thread page Subscribe / Unsubscribe (and the confirm shown from an email's unsubscribe link). */
export async function threadSubscriptionAction(fd: FormData) {
  const c = await requireCaller();
  const threadId = str(fd, "threadId");
  await guard(() => setThreadSubscription(c, threadId, str(fd, "subscribe") === "1"));
  if (str(fd, "from") === "email") redirect(`/t/${threadId}?unsubscribed=1`);
  revalidatePath(`/t/${threadId}`);
}

export async function markAllReadAction() {
  const c = await requireCaller();
  await markAllNotificationsRead(c);
  revalidatePath("/", "layout");
}

export type UploadSlotsResult = { ok: true; slots: UploadSlot[] } | { ok: false; error: string };

/** Validate files and hand back presigned PUT URLs so the browser can upload straight to storage. */
export async function createUploadSlotsAction(files: FileMeta[], existingCount: number): Promise<UploadSlotsResult> {
  const c = await requireCaller();
  try {
    const clean = (Array.isArray(files) ? files : []).map((f) => ({
      name: String(f?.name ?? ""),
      size: Number(f?.size),
      type: String(f?.type ?? ""),
    }));
    return { ok: true, slots: await createUploadSlots(c, clean, Number(existingCount) || 0) };
  } catch (e) {
    if (e instanceof DiscussionError) return { ok: false, error: e.message };
    throw e;
  }
}
