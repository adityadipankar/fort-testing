import type { FeedbackKind } from "@signal/core";

/** An email to one person. `text` is the plain version of `html`. */
export interface Mail {
  to: string;
  toName?: string;
  /** Who a reply goes to, when that isn't us. */
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends an email; throws when the provider refuses it. */
export type Mailer = (mail: Mail) => Promise<void>;

export const DEFAULT_FROM = { email: "hey@rigg.design", name: "RiggStudio" };

/**
 * Postmark transactional email API (https://postmarkapp.com/developer/api/email-api).
 * The sender must be a confirmed Sender Signature or on a domain verified in Postmark.
 * Brevo stays for marketing campaigns; app emails go through Postmark.
 */
export function postmarkMailer(serverToken: string, from = DEFAULT_FROM, stream = "outbound"): Mailer {
  const quote = (name: string) => `"${name.replace(/["\\]/g, "")}"`;
  return async (mail) => {
    const res = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { "X-Postmark-Server-Token": serverToken, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        From: `${quote(from.name)} <${from.email}>`,
        To: mail.toName ? `${quote(mail.toName)} <${mail.to}>` : mail.to,
        ...(mail.replyTo ? { ReplyTo: mail.replyTo } : {}),
        Subject: mail.subject,
        HtmlBody: mail.html,
        TextBody: mail.text,
        MessageStream: stream,
        TrackOpens: false,
        TrackLinks: "None",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Postmark refused the email: ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
  };
}

/** Prints emails instead of sending them (local development). */
export const consoleMailer: Mailer = async (mail) => {
  console.log(`[mail] to ${mail.to}${mail.replyTo ? `, reply to ${mail.replyTo}` : ""}: ${mail.subject}\n${mail.text}`);
};

/**
 * POSTMARK_SERVER_TOKEN sends real email (from MAIL_FROM, default hey@rigg.design;
 * POSTMARK_STREAM picks the message stream, default "outbound").
 * Without it, development prints emails to the console and production has
 * no mailer, so the apps hide "Forgot password?".
 */
export function mailerFromEnv(): Mailer | null {
  const token = process.env.POSTMARK_SERVER_TOKEN?.trim();
  if (token) {
    const from = process.env.MAIL_FROM?.trim();
    const sender = from ? { email: from, name: process.env.MAIL_FROM_NAME?.trim() || DEFAULT_FROM.name } : DEFAULT_FROM;
    return postmarkMailer(token, sender, process.env.POSTMARK_STREAM?.trim() || "outbound");
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV || process.env.VITEST) return null;
  return consoleMailer;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** What someone wrote on the Send feedback page, for our own inbox (Aditya, 2026-12-26). */
export function feedbackEmail(p: { kind: FeedbackKind; message: string; replyTo?: string; from?: string; user: { name: string; email: string }; team: string; appUrl: string }): Mail {
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  const facts = [
    `From: ${line(p.user.name) || "No name"} (${p.user.email})`,
    `Team: ${line(p.team)}`,
    ...(p.from ? [`Screen: ${p.appUrl}${p.from}`] : []),
    p.replyTo ? `Reply to: ${p.replyTo}` : "They don't want a reply.",
  ];
  return {
    to: DEFAULT_FROM.email,
    ...(p.replyTo ? { replyTo: p.replyTo } : {}),
    subject: `Feedback: ${p.kind === "positive" ? "something positive" : "something to fix or improve"}`,
    text: `${p.message}\n\n—\n${facts.join("\n")}`,
    html: `<!doctype html><html><body><p style="white-space:pre-wrap">${escapeHtml(p.message)}</p><hr><p>${facts.map(escapeHtml).join("<br>")}</p></body></html>`,
  };
}

/** A short branded email with one button, and optionally a code to type instead and a few plain links under it. */
export function linkEmail(p: { to: string; name?: string; subject: string; intro: string; button: string; url: string; code?: string; links?: { label: string; url: string; note: string }[]; outro: string }): Mail {
  const links = p.links ?? [];
  const hi = p.name ? `Hi ${p.name},` : "Hi,";
  const text = `${hi}\n\n${p.intro}\n\n${p.url}\n\n${p.code ? `Or enter this code on the page: ${p.code}\n\n` : ""}${links.map((l) => `${l.label}: ${l.note}\n${l.url}\n\n`).join("")}${p.outro}\n\nRiggStudio`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:15px;font-weight:600;padding-bottom:24px">RiggStudio</td></tr>
<tr><td style="font-size:14px;line-height:22px">${escapeHtml(hi)}<br><br>${escapeHtml(p.intro).replace(/\n/g, "<br>")}</td></tr>
<tr><td style="padding:24px 0"><a href="${escapeHtml(p.url)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:10px">${escapeHtml(p.button)}</a></td></tr>${
    p.code
      ? `
<tr><td style="font-size:14px;line-height:22px;padding-bottom:24px">Or enter this code on the page:<br><span style="font-size:24px;line-height:36px;font-weight:600;letter-spacing:4px">${escapeHtml(p.code)}</span></td></tr>`
      : ""
  }${links
    .map((l) => `
<tr><td style="font-size:14px;line-height:22px;padding-bottom:16px"><a href="${escapeHtml(l.url)}" style="color:#1a1a1a;font-weight:600">${escapeHtml(l.label)}</a><br>${escapeHtml(l.note)}</td></tr>`)
    .join("")}
<tr><td style="font-size:12px;line-height:18px;color:#6b6b6b">${escapeHtml(p.outro)}<br><br>If the button doesn't work, paste this link into your browser:<br><span style="word-break:break-all">${escapeHtml(p.url)}</span></td></tr>
</table></td></tr></table></body></html>`;
  return { to: p.to, toName: p.name, subject: p.subject, text, html };
}
