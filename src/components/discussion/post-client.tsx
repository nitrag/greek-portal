"use client";

import { useActionState, useRef, useState } from "react";
import { deleteThreadAction, editPostAction, moderateAction, replyAction } from "@/app/(app)/(board)/actions";
import { FormMessage, SubmitButton } from "@/components/form-bits";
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

const CONFIRM_WORD = "DELETE"; // must match DELETE_CONFIRM_WORD on the server

/**
 * Permanent delete, with two acknowledgements after the menu click: a "cannot be undone" checkbox and typing
 * DELETE. The button stays disabled until both are given, and the server checks both again.
 */
export function DeleteThreadControl({
  threadId,
  title,
  replyCount,
  attachmentCount,
}: {
  threadId: string;
  title: string;
  replyCount: number;
  attachmentCount: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [word, setWord] = useState("");
  const [state, action] = useActionState(deleteThreadAction, null);
  const ready = acknowledged && word.trim() === CONFIRM_WORD;
  const close = () => {
    dialog.current?.close();
    setAcknowledged(false);
    setWord("");
  };
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <>
      <button
        type="button"
        className="w-full rounded px-2 py-1 text-left text-xs text-danger hover:bg-red-50"
        onClick={() => dialog.current?.showModal()}
      >
        Delete permanently…
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="delete-thread-title"
        onClose={() => {
          setAcknowledged(false);
          setWord("");
        }}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-gray-200 p-0 shadow-xl backdrop:bg-black/40"
      >
        <form action={action} className="space-y-4 p-5">
          <input type="hidden" name="threadId" value={threadId} />
          <h2 id="delete-thread-title" className="text-lg font-semibold text-danger">
            Permanently delete this thread?
          </h2>
          <p className="text-sm text-gray-700">
            <span className="font-medium">“{title}”</span>, its opening post, {plural(replyCount, "reply", "replies")} and{" "}
            {plural(attachmentCount, "attachment", "attachments")} will be erased for everyone, along with reactions and notifications.
            This cannot be undone. To take it out of view while keeping it, use <span className="font-medium">Hide thread</span> instead.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="acknowledge"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5"
            />
            <span>I understand this permanently deletes the thread and cannot be undone.</span>
          </label>
          <div>
            <label htmlFor="delete-thread-word" className="label">
              Type <span className="font-mono font-semibold">{CONFIRM_WORD}</span> to confirm
            </label>
            <input
              id="delete-thread-word"
              name="confirmWord"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="input font-mono"
            />
          </div>
          <FormMessage state={state} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={close}>
              Cancel
            </button>
            <SubmitButton className="btn-danger" disabled={!ready}>
              Delete thread forever
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
