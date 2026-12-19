import type { ReactNode } from "react";

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;

/** Plain text with http(s) URLs turned into links (trailing punctuation stays outside the link). */
export function Linkified({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index!;
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    if (start > last) out.push(text.slice(last, start));
    out.push(
      <a key={start} href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-primary underline">
        {url}
      </a>,
    );
    last = start + url.length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}
