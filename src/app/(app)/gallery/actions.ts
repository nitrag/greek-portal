"use server";

import { revalidatePath } from "next/cache";
import { requireFeature } from "@/server/features";
import { isOfficer, requireMember } from "@/server/authz";
import { parseFilters, type GalleryFilters, type GalleryItem } from "@/lib/photos";
import {
  addComment,
  confirmPhotoUpload,
  createPhotoUpload,
  getPhotoDetail,
  listComments,
  listPhotos,
  markPhotoNotificationsRead,
  PhotoError,
  removePhoto,
  setCommentHidden,
  updatePhoto,
  type CommentView,
  type PhotoDetail,
  type PhotoEdit,
  type PhotoUploadInput,
  type PhotoUploadSlots,
} from "@/server/photos";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function caller() {
  const m = await requireMember();
  await requireFeature("gallery");
  return { memberId: m.member.id, isOfficer: isOfficer(m) };
}

/** Run a mutation, turning PhotoError into a user-facing message (anything else is a real bug and throws). */
async function guard<T>(fn: () => Promise<T>): Promise<Result<{ value: T }>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    if (e instanceof PhotoError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function startPhotoUploadAction(input: PhotoUploadInput): Promise<Result<{ slots: PhotoUploadSlots }>> {
  const c = await caller();
  const r = await guard(() => createPhotoUpload(c, input));
  return r.ok ? { ok: true, slots: r.value } : r;
}

export async function confirmPhotoUploadAction(id: string, tags: string[]): Promise<Result> {
  const c = await caller();
  const r = await guard(() => confirmPhotoUpload(c, String(id), tags));
  if (r.ok) revalidatePath("/gallery");
  return r.ok ? { ok: true } : r;
}

export async function loadMorePhotosAction(filters: GalleryFilters, cursor: string | null): Promise<{ items: GalleryItem[]; nextCursor: string | null }> {
  await caller();
  // re-parse so a tampered client object can only ever be a valid filter state
  return listPhotos(
    parseFilters({ tags: filters.tags?.join(","), year: String(filters.year ?? ""), by: filters.by ?? "", sort: filters.sort }),
    typeof cursor === "string" ? cursor : null,
  );
}

/** The lightbox detail. Opening a photo also marks the caller's notifications about it as read. */
export async function getPhotoDetailAction(id: string): Promise<{ detail: PhotoDetail | null; markedRead: number }> {
  const c = await caller();
  const detail = await getPhotoDetail(c, String(id));
  const markedRead = detail ? await markPhotoNotificationsRead(c, detail.id) : 0;
  return { detail, markedRead };
}

export async function addCommentAction(photoId: string, body: string): Promise<Result<{ comments: CommentView[] }>> {
  const c = await caller();
  const r = await guard(() => addComment(c, String(photoId), String(body)));
  if (!r.ok) return r;
  return { ok: true, comments: await listComments(c, photoId) };
}

export async function setCommentHiddenAction(photoId: string, commentId: string, hidden: boolean): Promise<Result<{ comments: CommentView[] }>> {
  const c = await caller();
  const r = await guard(() => setCommentHidden(c, String(commentId), Boolean(hidden)));
  if (!r.ok) return r;
  return { ok: true, comments: await listComments(c, photoId) };
}

export async function updatePhotoAction(id: string, edit: PhotoEdit): Promise<Result<{ photo: PhotoDetail | null }>> {
  const c = await caller();
  const r = await guard(() => updatePhoto(c, String(id), edit));
  if (!r.ok) return r;
  revalidatePath("/gallery");
  return { ok: true, photo: await getPhotoDetail(c, id) };
}

export async function removePhotoAction(id: string): Promise<Result> {
  const c = await caller();
  const r = await guard(() => removePhoto(c, String(id)));
  if (r.ok) revalidatePath("/gallery");
  return r.ok ? { ok: true } : r;
}
