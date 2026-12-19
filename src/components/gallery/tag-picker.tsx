"use client";

import { useId, useMemo, useState } from "react";
import { MAX_TAG_LENGTH, MAX_TAGS_PER_PHOTO, normalizeTagName, PRESET_TAGS, tagSlug } from "@/lib/tags";

export type TagSuggestion = { name: string; isPreset: boolean; count: number };

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
    on ? "border-brand-primary bg-brand-primary text-white" : "border-gray-300 bg-white text-gray-700 hover:border-brand-primary hover:text-brand-primary"
  }`;

/** Preset chips (toggle) plus free-form tags with autocomplete over every existing tag. Case-insensitive unique. */
export function TagPicker({
  value,
  onChange,
  suggestions,
  label = "Tags",
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions: TagSuggestion[];
  label?: string;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const has = (n: string) => value.some((v) => tagSlug(v) === tagSlug(n));
  const custom = value.filter((v) => !PRESET_TAGS.some((p) => tagSlug(p) === tagSlug(v)));

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    return suggestions
      .filter((s) => !s.isPreset && !has(s.name) && s.name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || b.count - a.count)
      .slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, suggestions, value]);

  function toggle(name: string) {
    onChange(has(name) ? value.filter((v) => tagSlug(v) !== tagSlug(name)) : value.length >= MAX_TAGS_PER_PHOTO ? value : [...value, name]);
  }
  function add(raw: string) {
    const n = normalizeTagName(raw);
    setText("");
    if (!n || has(n) || value.length >= MAX_TAGS_PER_PHOTO) return;
    // reuse the spelling of an existing tag (tags are case-insensitive)
    const existing = suggestions.find((s) => tagSlug(s.name) === tagSlug(n));
    onChange([...value, existing?.name ?? n]);
  }

  return (
    <div className="space-y-2" data-testid="tag-picker">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label}: presets`}>
        {PRESET_TAGS.map((p) => (
          <button key={p} type="button" aria-pressed={has(p)} onClick={() => toggle(p)} className={chip(has(p))}>
            {p}
          </button>
        ))}
        {custom.map((t) => (
          <button key={t} type="button" onClick={() => toggle(t)} className={`${chip(true)} inline-flex items-center gap-1`} aria-label={`Remove tag ${t}`}>
            {t}
            <span aria-hidden>×</span>
          </button>
        ))}
      </div>
      <div className="relative">
        <input
          className="input !py-1.5"
          placeholder="Add a tag…"
          aria-label={`${label}: add a tag`}
          aria-controls={listId}
          autoComplete="off"
          maxLength={MAX_TAG_LENGTH}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(text);
            } else if (e.key === "Backspace" && !text && custom.length) {
              toggle(custom[custom.length - 1]);
            }
          }}
        />
        {open && matches.length > 0 && (
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border border-gray-200 bg-white py-1 text-sm shadow-lg">
            {matches.map((m) => (
              <li key={m.name} role="option" aria-selected={false}>
                <button type="button" className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-brand-primary-soft" onMouseDown={(e) => e.preventDefault()} onClick={() => add(m.name)}>
                  <span>{m.name}</span>
                  <span className="text-xs text-gray-500">{m.count}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
