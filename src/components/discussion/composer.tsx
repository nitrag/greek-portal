"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import type { AttachmentView } from "@/lib/attachments";
import { mentionToken } from "@/lib/mentions";
import { AttachmentField } from "./attachment-field";
import type { ActionResult } from "@/server/members";

type Suggestion = { id: string; name: string };
const TRIGGER = /(?:^|\s)@([^\s@[\]()]{1,30}(?: [^\s@[\]()]{0,30})?)$/;

/** Markdown textarea with @-mention autocomplete that inserts `@[Name](uuid)`. */
export function Composer({
  name = "body",
  defaultValue = "",
  rows = 5,
  placeholder,
}: {
  name?: string;
  defaultValue?: string;
  rows?: number;
  placeholder?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(0);
  const [anchor, setAnchor] = useState<{ start: number; end: number } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (!anchor) return;
    const q = value.slice(anchor.start + 1, anchor.end);
    const id = ++seq.current;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/mentions?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (!res.ok || id !== seq.current) return;
        const data = (await res.json()) as Suggestion[];
        setItems(data);
        setActive(0);
      } catch {
        /* aborted or offline */
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [anchor, value]);

  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setValue(v);
    const caret = e.target.selectionStart;
    const m = TRIGGER.exec(v.slice(0, caret));
    if (m) setAnchor({ start: caret - m[1].length - 1, end: caret });
    else close();
  }
  function close() {
    seq.current++;
    setAnchor(null);
    setItems([]);
  }
  function pick(s: Suggestion) {
    if (!anchor) return;
    const token = mentionToken(s.name, s.id) + " ";
    const next = value.slice(0, anchor.start) + token + value.slice(anchor.end);
    setValue(next);
    close();
    const pos = anchor.start + token.length;
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (!anchor || !items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + items.length) % items.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        name={name}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(close, 150)}
        rows={rows}
        placeholder={placeholder}
        className="input"
        required
      />
      {anchor && items.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-2 z-20 mt-1 max-h-56 w-64 overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={s.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              className={`cursor-pointer px-3 py-1.5 text-sm ${i === active ? "bg-brand-primary-soft text-brand-primary" : ""}`}
            >
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-gray-500">Markdown supported. Type @ to mention someone.</p>
    </div>
  );
}

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

/** Form around a Composer (optionally with a title) bound to a server action. */
export function PostForm({
  action,
  hidden = {},
  submitLabel,
  defaultBody = "",
  defaultTitle,
  placeholder,
  rows,
  onDone,
  onCancel,
  resetOnSuccess,
  existingAttachments,
  children,
}: {
  action: Action;
  hidden?: Record<string, string>;
  submitLabel: string;
  defaultBody?: string;
  defaultTitle?: string;
  placeholder?: string;
  rows?: number;
  onDone?: () => void;
  onCancel?: () => void;
  resetOnSuccess?: boolean;
  /** edit mode: files already on the post (can be removed) */
  existingAttachments?: AttachmentView[];
  children?: React.ReactNode;
}) {
  const [gen, setGen] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [state, formAction] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const r = await action(prev, fd);
    if (r.ok) {
      if (resetOnSuccess) setGen((g) => g + 1);
      onDone?.();
    }
    return r;
  }, null);
  return (
    <form action={formAction} className="space-y-3">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {defaultTitle !== undefined && (
        <div>
          <label className="label" htmlFor="title">
            Title
          </label>
          <input id="title" name="title" defaultValue={defaultTitle} maxLength={200} className="input" required />
        </div>
      )}
      {children}
      <Composer key={gen} defaultValue={defaultBody} placeholder={placeholder} rows={rows} />
      <AttachmentField key={`a${gen}`} existing={existingAttachments} onBusyChange={setUploading} />
      <div className="flex items-center gap-2">
        <SubmitButton disabled={uploading}>{uploading ? "Uploading…" : submitLabel}</SubmitButton>
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <FormMessage state={state && !state.ok ? state : null} />
      </div>
    </form>
  );
}
