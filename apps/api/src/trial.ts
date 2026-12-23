import { LAUNCH_OFFER, PLANS, TRIAL_PLAN, launchOfferOn } from "@signal/core";
import { claimTrialReminders, unclaimTrialReminder, type Db } from "@signal/db";
import { linkEmail, type Mail, type Mailer } from "./mail";
import { reportError } from "./sentry";

const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The "your trial ends soon" email to one owner or admin. */
export function trialReminderEmail(p: { to: string; name: string; teamName: string; trialEndsAt: Date; appUrl: string }): Mail {
  const plan = PLANS[TRIAL_PLAN].name;
  return linkEmail({
    to: p.to,
    name: p.name,
    subject: `Your RiggStudio ${plan} trial ends on ${fmtDate(p.trialEndsAt)}`,
    intro: `The free ${plan} trial for ${p.teamName} ends on ${fmtDate(p.trialEndsAt)}. After that the team moves to the Free plan: 1 editor and 3 active projects. Nothing is deleted, and you can still open, share and export everything. To keep ${plan}, choose a plan before then.${launchOfferOn() ? ` Choose yearly billing by ${LAUNCH_OFFER.lastDay} and your first year is ${LAUNCH_OFFER.percent}% off.` : ""}`,
    button: "Choose a plan",
    url: `${p.appUrl.replace(/\/+$/, "")}/billing`,
    outro: "No card was taken for the trial, and nothing is charged unless you upgrade.",
  });
}

/** Sends the reminders that are due. Returns how many emails went out. */
export async function sendTrialReminders(db: Db, mailer: Mailer, appUrl: string, now = new Date()): Promise<number> {
  let sent = 0;
  for (const r of await claimTrialReminders(db, now)) {
    try {
      for (const person of r.to) {
        await mailer(trialReminderEmail({ to: person.email, name: person.name, teamName: r.teamName, trialEndsAt: r.trialEndsAt, appUrl }));
        sent++;
      }
    } catch (e) {
      console.error("trial reminder", r.teamId, e);
      reportError(e, { job: "trial reminder" });
      await unclaimTrialReminder(db, r.teamId);
    }
  }
  return sent;
}

/** Checks for due trial reminders now and then every `everyMs` (hourly by default). */
export function startTrialReminders(db: Db, mailer: Mailer, appUrl: string, everyMs = 3_600_000): () => void {
  const run = () => void sendTrialReminders(db, mailer, appUrl).catch((e) => {
    console.error("trial reminders", e);
    reportError(e, { job: "trial reminders" });
  });
  const timer = setInterval(run, everyMs);
  (timer as { unref?: () => void }).unref?.();
  run();
  return () => clearInterval(timer);
}
