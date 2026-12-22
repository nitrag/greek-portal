"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { CHANNEL_DESCRIPTION_MAX, CHANNEL_NAME_MAX, CHANNEL_SLUG_MAX, channelSlug } from "@/lib/channels";
import { channelOpAction, createChannelAction, updateChannelAction } from "../actions";

type ChannelValues = {
  id?: string;
  name: string;
  description: string | null;
  visibility: string;
  membersCanPost: boolean;
};

/** Name, description, who can see it, who can start threads. Shared by the create and edit forms. */
function ChannelFields({ prefix, values, onName }: { prefix: string; values?: ChannelValues; onName?: (name: string) => void }) {
  return (
    <>
      <div>
        <label htmlFor={`${prefix}-name`} className="label">
          Name
        </label>
        <input
          id={`${prefix}-name`}
          name="name"
          required
          maxLength={CHANNEL_NAME_MAX}
          defaultValue={values?.name}
          onChange={(e) => onName?.(e.target.value)}
          className="input"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-description`} className="label">
          Description <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <input
          id={`${prefix}-description`}
          name="description"
          maxLength={CHANNEL_DESCRIPTION_MAX}
          defaultValue={values?.description ?? ""}
          className="input"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-visibility`} className="label">
          Who can see it
        </label>
        <select id={`${prefix}-visibility`} name="visibility" defaultValue={values?.visibility ?? "all"} className="input">
          <option value="all">All members</option>
          <option value="officers">Officers only</option>
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="membersCanPost" defaultChecked={values?.membersCanPost ?? true} />
        Members can start threads (officers always can; anyone who can see a thread can reply)
      </label>
    </>
  );
}

export function ChannelEditor({ channel }: { channel: ChannelValues & { id: string; name: string } }) {
  const [state, action] = useActionState(updateChannelAction, null);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (state?.ok && details.current) details.current.open = false;
  }, [state]);
  return (
    <details ref={details}>
      <summary className="cursor-pointer text-sm text-brand-primary hover:underline">Edit {channel.name}</summary>
      <form action={action} className="mt-3 space-y-3">
        <input type="hidden" name="id" value={channel.id} />
        <ChannelFields prefix={`edit-${channel.id}`} values={channel} />
        <div className="flex items-center gap-3">
          <SubmitButton>Save channel</SubmitButton>
          <FormMessage state={state} />
        </div>
      </form>
    </details>
  );
}

export function NewChannelForm() {
  // bumped on success: remounts the inputs so the form starts empty again
  const [generation, setGeneration] = useState(0);
  const [state, action] = useActionState(async (prev: Awaited<ReturnType<typeof createChannelAction>> | null, fd: FormData) => {
    const r = await createChannelAction(prev, fd);
    if (r.ok) setGeneration((g) => g + 1);
    return r;
  }, null);
  return (
    <form action={action} className="card space-y-3">
      <NewChannelInputs key={generation} />
      <div className="flex items-center gap-3">
        <SubmitButton>Create channel</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

function NewChannelInputs() {
  const [name, setName] = useState("");
  return (
    <>
      <ChannelFields prefix="new-channel" onName={setName} />
      <div>
        <label htmlFor="new-channel-slug" className="label">
          Address <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <div className="flex items-center gap-1">
          <span className="text-sm text-gray-500">/c/</span>
          <input
            id="new-channel-slug"
            name="slug"
            placeholder={channelSlug(name) || "made-from-the-name"}
            maxLength={CHANNEL_SLUG_MAX}
            className="input font-mono"
            aria-describedby="new-channel-slug-hint"
          />
        </div>
        <p id="new-channel-slug-hint" className="mt-1 text-xs text-gray-500">
          Lowercase letters, numbers and dashes. Leave blank to use the name. It can&apos;t be changed later.
        </p>
      </div>
    </>
  );
}

function OpButton({ op, label, disabled, className = "btn-ghost !px-2 !py-1 text-xs" }: { op: string; label: string; disabled?: boolean; className?: string }) {
  return (
    <button type="submit" name="op" value={op} disabled={disabled} className={className}>
      {label}
    </button>
  );
}

export function ChannelRowActions({
  id,
  name,
  archived,
  canMoveUp,
  canMoveDown,
  canDelete,
}: {
  id: string;
  name: string;
  archived: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canDelete: boolean;
}) {
  const [state, action, pending] = useActionState(channelOpAction, null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap justify-end gap-1">
        <button type="submit" name="op" value="up" disabled={pending || !canMoveUp} aria-label={`Move ${name} up`} className="btn-ghost !px-2 !py-1 text-xs">
          ↑
        </button>
        <button type="submit" name="op" value="down" disabled={pending || !canMoveDown} aria-label={`Move ${name} down`} className="btn-ghost !px-2 !py-1 text-xs">
          ↓
        </button>
        <OpButton op={archived ? "restore" : "archive"} label={archived ? "Restore" : "Archive"} disabled={pending} />
        {canDelete &&
          (confirmDelete ? (
            <>
              <OpButton op="delete" label={`Delete ${name}`} disabled={pending} className="btn-danger !px-2 !py-1 text-xs" />
              <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn-ghost !px-2 !py-1 text-xs text-danger" onClick={() => setConfirmDelete(true)}>
              Delete…
            </button>
          ))}
      </div>
      {state && !state.ok && <FormMessage state={state} />}
    </form>
  );
}
