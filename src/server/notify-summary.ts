import { getBranding } from "./branding";
import type { RenderedNotification } from "./notify-render";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SECTIONS: { title: string; kinds: string[] }[] = [
  { title: "Mentions", kinds: ["mention", "mention_all"] },
  { title: "Announcements", kinds: ["announcement"] },
  { title: "Discussions", kinds: ["reply", "watched_reply", "new_thread"] },
  { title: "Photos", kinds: ["photo_comment", "photo_upload"] },
  { title: "Calendar", kinds: ["event", "event_cancelled"] },
];

/** Pure apart from branding: the 9am summary of a push user's unread notifications. */
export async function renderMorningSummary(items: { kind: string; r: RenderedNotification }[], unread: number, base: string) {
  const { siteName, primaryColor } = await getBranding();
  const color = esc(primaryColor);
  const subject = `${unread} unread notification${unread === 1 ? "" : "s"} on ${siteName}`;
  const sections = SECTIONS.map((s) => ({ title: s.title, items: items.filter((i) => s.kinds.includes(i.kind)) })).filter((s) => s.items.length);
  const text = [
    `You have ${unread} unread notification${unread === 1 ? "" : "s"} from the last day.`,
    ...sections.map((s) => `\n${s.title}\n${s.items.map((i) => `- ${i.r.what}\n  ${i.r.url}`).join("\n")}`),
    `\nAll notifications: ${base}/notifications`,
    `Change email notifications in your profile: ${base}/profile`,
  ].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222">
<h2 style="color:${color};margin:0 0 12px">${esc(subject)}</h2>
<p>Here is what you haven't opened yet from the last day.</p>
${sections
  .map(
    (s) =>
      `<h3>${esc(s.title)}</h3><ul style="padding-left:18px">${s.items
        .map((i) => `<li style="margin:0 0 8px"><a href="${esc(i.r.url)}" style="color:${color};font-weight:600">${esc(i.r.what)}</a>${i.r.excerpt ? `<br><span style="color:#666;font-size:13px">${esc(i.r.excerpt.slice(0, 160))}</span>` : ""}</li>`)
        .join("")}</ul>`,
  )
  .join("\n")}
<p><a href="${esc(`${base}/notifications`)}" style="color:${color}">See all notifications</a></p>
<p style="color:#666;font-size:12px;margin-top:24px">You get this morning summary because push notifications are on for one of your devices. <a href="${esc(`${base}/profile`)}">Change email notifications in your profile</a>. Sent by ${esc(siteName)}.</p>
</div>`;
  return { subject, html, text };
}
