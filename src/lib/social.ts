/** Pure normaliser for profile links. Client-safe (no imports). */

export const SOCIAL_PLATFORMS = ["facebook", "instagram", "x", "youtube", "linkedin", "website"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "Twitter / X",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  website: "Website",
};

export const MAX_URL_LENGTH = 300;

export type SocialResult = { ok: true; url: string | null } | { ok: false; error: string };

const HOSTS: Record<Exclude<SocialPlatform, "website">, string[]> = {
  facebook: ["facebook.com", "fb.com"],
  instagram: ["instagram.com"],
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com"],
  linkedin: ["linkedin.com"],
};

const HANDLE_RE: Record<Exclude<SocialPlatform, "website">, RegExp> = {
  facebook: /^[A-Za-z0-9.]{3,50}$/,
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  x: /^[A-Za-z0-9_]{1,15}$/,
  youtube: /^[A-Za-z0-9._-]{3,30}$/,
  linkedin: /^[A-Za-z0-9_%-]{3,100}$/,
};

const fail = (platform: SocialPlatform): SocialResult => ({
  ok: false,
  error:
    platform === "website"
      ? "Website must be a valid http(s) address, such as https://example.com."
      : `${SOCIAL_LABELS[platform]}: enter a profile link on that site or a handle such as @name.`,
});

const ok = (url: string): SocialResult => ({ ok: true, url });

function parseUrl(input: string): URL | null {
  let candidate = input;
  if (!/^https?:\/\//i.test(input)) {
    // any other scheme (javascript:, data:, mailto:, ftp://) is refused; "host:8080/x" is a host with a port
    if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[^/\s:]+:\d+(\/|$)/.test(input)) return null;
    candidate = `https://${input}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

function hostOf(u: URL): string {
  return u.hostname.toLowerCase().replace(/^(www|m|mobile|mbasic|web)\./, "");
}

const segments = (u: URL) => u.pathname.split("/").filter(Boolean).map((s) => decodeURIComponentSafe(s));
function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Normalise one profile link. Blank -> `{ok:true,url:null}`. Platform fields accept a full URL on that
 * platform's host (or a bare handle, with or without `@`) and return a canonical https URL; the
 * website field accepts any http(s) URL (a bare domain gets `https://`).
 */
export function normalizeSocial(platform: SocialPlatform, raw: string): SocialResult {
  const input = (raw ?? "").trim();
  if (!input) return { ok: true, url: null };
  if (input.length > MAX_URL_LENGTH || /[\s\u0000-\u001f]/.test(input)) return fail(platform);

  if (platform === "website") {
    const u = parseUrl(input);
    if (!u || !u.hostname.includes(".") || /\.$/.test(u.hostname)) return fail(platform);
    const href = u.href.replace(/\/$/, "");
    return href.length > MAX_URL_LENGTH ? fail(platform) : ok(href);
  }

  const lower = input.toLowerCase();
  // "max.member" is a handle (dots are legal); "instagram.com/x" and "www.x.com" are links
  const isUrl =
    /^[a-z][a-z0-9+.-]*:/i.test(input) ||
    input.includes("/") ||
    HOSTS[platform].some((h) => lower === h || lower.endsWith("." + h));
  const bare = input.replace(/^@/, "");

  if (!isUrl) {
    if (!HANDLE_RE[platform].test(bare)) return fail(platform);
    return ok(canonical(platform, bare));
  }

  const u = parseUrl(input);
  if (!u) return fail(platform);
  const host = hostOf(u);
  if (!HOSTS[platform].some((h) => host === h)) return fail(platform);
  const seg = segments(u);

  switch (platform) {
    case "facebook": {
      if (seg[0] === "profile.php") {
        const id = u.searchParams.get("id");
        return id && /^\d{5,25}$/.test(id) ? ok(`https://www.facebook.com/profile.php?id=${id}`) : fail(platform);
      }
      const handle = seg[0]?.replace(/^@/, "");
      if (!handle || !/^[A-Za-z0-9.-]{3,80}$/.test(handle)) return fail(platform);
      return ok(`https://www.facebook.com/${handle}`);
    }
    case "instagram": {
      const handle = seg[0]?.replace(/^@/, "");
      if (!handle || !HANDLE_RE.instagram.test(handle)) return fail(platform);
      return ok(canonical(platform, handle));
    }
    case "x": {
      const handle = seg[0]?.replace(/^@/, "");
      if (!handle || !HANDLE_RE.x.test(handle)) return fail(platform);
      return ok(canonical(platform, handle));
    }
    case "youtube": {
      const first = seg[0] ?? "";
      if (first.startsWith("@") && HANDLE_RE.youtube.test(first.slice(1))) return ok(canonical(platform, first.slice(1)));
      if (["channel", "c", "user"].includes(first) && seg[1] && /^[A-Za-z0-9._-]{1,100}$/.test(seg[1])) {
        return ok(`https://www.youtube.com/${first}/${seg[1]}`);
      }
      return fail(platform);
    }
    case "linkedin": {
      if (["in", "company", "school"].includes(seg[0] ?? "") && seg[1] && HANDLE_RE.linkedin.test(seg[1])) {
        return ok(`https://www.linkedin.com/${seg[0]}/${seg[1]}`);
      }
      return fail(platform);
    }
  }
}

function canonical(platform: Exclude<SocialPlatform, "website">, handle: string): string {
  switch (platform) {
    case "facebook":
      return `https://www.facebook.com/${handle}`;
    case "instagram":
      return `https://www.instagram.com/${handle}`;
    case "x":
      return `https://x.com/${handle}`;
    case "youtube":
      return `https://www.youtube.com/@${handle}`;
    case "linkedin":
      return `https://www.linkedin.com/in/${handle}`;
  }
}

/** Only ever render stored links that are plain http(s). */
export function safeHref(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}
