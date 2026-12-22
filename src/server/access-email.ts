const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Mail = { subject: string; text: string; html: string };

/** Sent when an officer approves an access request: you're in, sign in, then check your profile. */
export function composeApprovalEmail(o: { siteName: string; baseUrl: string; firstName?: string | null; primaryColor?: string }): Mail {
  const base = o.baseUrl.replace(/\/$/, "");
  const loginUrl = `${base}/login`;
  const profileUrl = `${base}/profile`;
  const name = esc(o.siteName);
  const color = /^#[0-9a-f]{6}$/i.test(o.primaryColor ?? "") ? o.primaryColor! : "#1f3a8a";
  const greeting = o.firstName?.trim() ? `Hi ${o.firstName.trim()},` : "Hi,";
  return {
    subject: `You're approved for ${o.siteName}`,
    text: [
      greeting,
      "",
      `An officer approved your access to ${o.siteName}. Sign in with this email address:`,
      loginUrl,
      "",
      "Once you're signed in, please take a minute to review and update your profile (contact info, address and so on) so other members can reach you:",
      profileUrl,
    ].join("\n"),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1f2937">
<h1 style="font-size:20px;margin:0 0 16px;color:${color}">${name}</h1>
<p style="margin:0 0 16px">${esc(greeting)}</p>
<p style="margin:0 0 16px">An officer approved your access to ${name}. Sign in with this email address:</p>
<p style="margin:0 0 24px"><a href="${esc(loginUrl)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Sign in</a></p>
<p style="margin:0 0 8px">Once you're signed in, please take a minute to review and update your profile (contact info, address and so on) so other members can reach you:</p>
<p style="margin:0"><a href="${esc(profileUrl)}" style="color:${color};font-weight:600">Update your profile</a></p>
</div>`,
  };
}
