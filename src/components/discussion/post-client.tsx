"use client";

import { useState } from "react";
import { editPostAction, moderateAction, replyAction } from "@/app/(app)/(board)/actions";
import type { AttachmentView } from "@/lib/attachments";
import { PostForm } from "./composer";

/** Shows the rendered post (children) with an inline edit form for permitted users. */
export function EditablePost({
  postId,
  threadId,
  initialBody,
  title,
  canEdit,
  attachments,
  children,
}: {
  postId: string;
  threadId: string;
  initialBody: string;
  /** set for the opening post: the title is editable too */
  title?: string;
  canEdit: boolean;
  attachments?: AttachmentView[];
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <PostForm
        action={editPostAction}
        hidden={{ postId, threadId }}
        defaultBody={initialBody}
        defaultTitle={title}
        existingAttachments={attachments ?? []}
        submitLabel="Save changes"
        onDone={() => setEditing(false)}
        onCancel={() => setEditing(false)}
      />
    );
  }
  return (
    <>
      {children}
      {canEdit && (
        <button className="mt-2 text-xs text-gray-500 hover:text-brand-primary" onClick={() => setEditing(true)}>
          Edit
        </button>
      )}
    </>
  );
}

export function ReplyButton({ threadId, parentPostId }: { threadId: string; parentPostId: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="text-xs text-gray-500 hover:text-brand-primary" onClick={() => setOpen(true)}>
        Reply
      </button>
    );
  }
  return (
    <div className="mt-2 w-full">
      <PostForm
        action={replyAction}
        hidden={{ threadId, parentPostId }}
        submitLabel="Reply"
        rows={3}
        resetOnSuccess
        onDone={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

/** "Hide" button that reveals a reason field + confirm/cancel on first click. */
export function HideControl({ op, threadId, postId, label = "Hide" }: { op: string; threadId: string; postId?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="rounded px-2 py-1 text-left text-xs hover:bg-gray-100" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <form action={moderateAction} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="threadId" value={threadId} />
      {postId && <input type="hidden" name="postId" value={postId} />}
      <input name="reason" required autoFocus placeholder="Reason" className="input !w-32 !py-1" />
      <button className="rounded px-2 py-1 text-xs hover:bg-gray-100">Confirm hide</button>
      <button type="button" className="rounded px-2 py-1 text-xs text-gray-500 hover:bg-gray-100" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}
