export const LINK_MINUTES = 15;
export const CODE_MINUTES = 10;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** "123456" -> "123 456" (easier to read and copy; the login form accepts the spaces). */
export const formatCode = (otp: string) => (otp.length === 6 ? `${otp.slice(0, 3)} ${otp.slice(3)}` : otp);

type Mail = { subject: string; text: string; html: string };

/** The one sign-in email: a magic link for normal browsers and a code for installed (home screen) apps. */
export function composeSignInEmail(o: { siteName: string; url: string; otp: string; primaryColor?: string }): Mail {
  const code = formatCode(o.otp);
  const name = esc(o.siteName);
  const color = /^#[0-9a-f]{6}$/i.test(o.primaryColor ?? "") ? o.primaryColor! : "#1f3a8a";
  return {
    subject: `Your sign-in link and code for ${o.siteName}`,
    text: [
      `Sign in to ${o.siteName}`,
      "",
      "Click this link to sign in:",
      o.url,
      "",
      `Or enter this code in the app: ${code}`,
      "",
      `The link expires in ${LINK_MINUTES} minutes and the code in ${CODE_MINUTES} minutes. If you did not request this, ignore this email.`,
    ].join("\n"),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1f2937">
<h1 style="font-size:20px;margin:0 0 16px;color:${color}">${name}</h1>
<p style="margin:0 0 16px">Sign in to ${name}:</p>
<p style="margin:0 0 24px"><a href="${esc(o.url)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Sign in</a></p>
<p style="margin:0 0 8px">Or enter this code in the app:</p>
<p style="margin:0 0 24px;font-size:32px;font-weight:700;letter-spacing:6px;font-family:ui-monospace,Menlo,Consolas,monospace">${code}</p>
<p style="margin:0;color:#666;font-size:13px">The link expires in ${LINK_MINUTES} minutes and the code in ${CODE_MINUTES} minutes. If you did not request this, ignore this email.</p>
</div>`,
  };
}

/** Code-only email, for a code requested outside the login form's combined flow. */
export function composeCodeEmail(o: { siteName: string; otp: string }): Mail {
  const code = formatCode(o.otp);
  const name = esc(o.siteName);
  return {
    subject: `Your sign-in code for ${o.siteName}`,
    text: `Your ${o.siteName} sign-in code: ${code}\n\nIt expires in ${CODE_MINUTES} minutes. If you did not request it, ignore this email.`,
    html: `<p>Your ${name} sign-in code:</p><p style="font-size:28px;font-weight:700;letter-spacing:5px">${code}</p><p style="color:#666">It expires in ${CODE_MINUTES} minutes. If you did not request it, ignore this email.</p>`,
  };
}

/** Link-only email (a magic link requested outside the login form's combined flow). */
export function composeLinkEmail(o: { siteName: string; url: string }): Mail {
  const name = esc(o.siteName);
  return {
    subject: `Your ${o.siteName} sign-in link`,
    text: `Sign in to ${o.siteName}:\n\n${o.url}\n\nThis link expires in ${LINK_MINUTES} minutes. If you did not request it, ignore this email.`,
    html: `<p>Sign in to ${name}:</p><p><a href="${esc(o.url)}">Sign in</a></p><p style="color:#666">This link expires in ${LINK_MINUTES} minutes. If you did not request it, ignore this email.</p>`,
  };
}
