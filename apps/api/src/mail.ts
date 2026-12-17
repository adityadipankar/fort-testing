/** An email to one person. `text` is the plain version of `html`. */
export interface Mail {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends an email; throws when the provider refuses it. */
export type Mailer = (mail: Mail) => Promise<void>;

export const DEFAULT_FROM = { email: "hey@rigg.design", name: "RiggStudio" };

/**
 * Brevo transactional email API (https://developers.brevo.com/reference/sendtransacemail).
 * The sender address must be a verified sender or on a domain authenticated in Brevo.
 */
export function brevoMailer(apiKey: string, from = DEFAULT_FROM): Mailer {
  return async (mail) => {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: from,
        to: [{ email: mail.to, ...(mail.toName ? { name: mail.toName } : {}) }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Brevo refused the email: ${res.status} ${await res.text().catch(() => "")}`.slice(0, 300));
  };
}

/** Prints emails instead of sending them (local development). */
export const consoleMailer: Mailer = async (mail) => {
  console.log(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
};

/**
 * BREVO_API_KEY sends real email (from MAIL_FROM, default hey@rigg.design).
 * Without it, development prints emails to the console and production has
 * no mailer, so the apps hide "Forgot password?".
 */
export function mailerFromEnv(): Mailer | null {
  const key = process.env.BREVO_API_KEY;
  if (key) {
    const from = process.env.MAIL_FROM?.trim();
    return brevoMailer(key, from ? { email: from, name: process.env.MAIL_FROM_NAME?.trim() || DEFAULT_FROM.name } : DEFAULT_FROM);
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV || process.env.VITEST) return null;
  return consoleMailer;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** A short branded email with one button. */
export function linkEmail(p: { to: string; name?: string; subject: string; intro: string; button: string; url: string; outro: string }): Mail {
  const hi = p.name ? `Hi ${p.name},` : "Hi,";
  const text = `${hi}\n\n${p.intro}\n\n${p.url}\n\n${p.outro}\n\nRiggStudio`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:15px;font-weight:600;padding-bottom:24px">RiggStudio</td></tr>
<tr><td style="font-size:14px;line-height:22px">${escape(hi)}<br><br>${escape(p.intro)}</td></tr>
<tr><td style="padding:24px 0"><a href="${escape(p.url)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:10px">${escape(p.button)}</a></td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#6b6b6b">${escape(p.outro)}<br><br>If the button doesn't work, paste this link into your browser:<br><span style="word-break:break-all">${escape(p.url)}</span></td></tr>
</table></td></tr></table></body></html>`;
  return { to: p.to, toName: p.name, subject: p.subject, text, html };
}
