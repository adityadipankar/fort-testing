/**
 * RiggStudio plans. Only editors (team members) are billed; people a project
 * is shared with (viewers, clients, outside surveyors) are always free.
 *
 * Prices are what the pricing page and billing page show, in US dollars per
 * editor per month. Paddle holds the real prices (and localises them at
 * checkout); keep these in step with the Paddle catalog.
 */
export type PlanId = "free" | "pro" | "team";
export type PaidPlanId = Exclude<PlanId, "free">;
export type BillingInterval = "month" | "year";

export interface PlanInfo {
  id: PlanId;
  name: string;
  /** Short line under the name. */
  blurb: string;
  /** USD per editor per month; yearly is billed as 12 × this. */
  price: { month: number; year: number };
  /** Editor seats the plan allows (null = no limit). Viewer seats are free and unlimited on every plan. */
  maxEditors: number | null;
  maxProjects: number | null;
  features: string[];
}

export const PLANS: Record<PlanId, PlanInfo> = {
  free: {
    id: "free",
    name: "Free",
    blurb: "For trying RiggStudio on a real job",
    price: { month: 0, year: 0 },
    maxEditors: 1,
    maxProjects: 3,
    features: [
      "1 editor",
      "3 active projects",
      "Site surveys, flowmaps and BOMs",
      "Rigg Survey phone app",
      "Unlimited viewers and clients",
      "PDF and CSV export",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    blurb: "For designers and small integrators",
    price: { month: 36, year: 29 },
    maxEditors: 10,
    maxProjects: null,
    features: [
      "Unlimited projects",
      "Up to 10 editors",
      "Live co-editing and comments",
      "Proposals and branded PDFs",
      "Invoices, with QuickBooks and Xero export",
      "Team library of your own products",
      "Email support",
    ],
  },
  team: {
    id: "team",
    name: "Team",
    blurb: "For integrators running many jobs at once",
    price: { month: 59, year: 49 },
    maxEditors: null,
    maxProjects: null,
    features: [
      "Everything in Pro",
      "Unlimited editors",
      "Priority support",
      "An onboarding call for your team",
      "Help moving your existing drawings over",
      "Audit log and admin controls",
    ],
  },
};

export const PAID_PLANS: PaidPlanId[] = ["pro", "team"];

/** Yearly saving against paying monthly, as a whole percent (e.g. 19). */
export const yearlySaving = (plan: PaidPlanId) =>
  Math.round((1 - PLANS[plan].price.year / PLANS[plan].price.month) * 100);

/**
 * Subscription states that keep a paid plan's features on. past_due keeps
 * them while Paddle retries the payment; paused and canceled fall back to Free.
 */
export const ACTIVE_SUBSCRIPTION = new Set(["active", "trialing", "past_due"]);

/**
 * Every new team gets Pro free for this many days, with no card. When the
 * trial ends without a subscription the team is on Free (nothing is locked).
 */
export const TRIAL_DAYS = 14;
export const TRIAL_PLAN: PaidPlanId = "pro";

/** Owners and admins get an email this many days before the trial ends. */
export const TRIAL_REMINDER_DAYS = 3;

/** When a trial that starts at `from` ends. */
export const trialEnd = (from: Date = new Date()) => new Date(from.getTime() + TRIAL_DAYS * 86_400_000);

/** True while a team's free trial is still running. */
export const onTrial = (trialEndsAt: Date | string | null | undefined, now: Date = new Date()) =>
  !!trialEndsAt && new Date(trialEndsAt).getTime() > now.getTime();

/**
 * The plan a team actually gets, given what it pays for and its subscription
 * state. A paid subscription wins; otherwise a running trial gives TRIAL_PLAN.
 * Leave trialEndsAt out to ask what the team pays for (e.g. revenue figures).
 */
export function effectivePlan(
  plan: string | null | undefined,
  status: string | null | undefined,
  trialEndsAt?: Date | string | null,
  now: Date = new Date(),
): PlanId {
  if ((plan === "pro" || plan === "team") && status && ACTIVE_SUBSCRIPTION.has(status)) return plan;
  if (onTrial(trialEndsAt, now)) return TRIAL_PLAN;
  return "free";
}

/**
 * Seats in a team, like Figma's: an editor seat (billed) changes designs; a
 * viewer seat (free) opens projects and comments. Owners and admins always
 * have an editor seat.
 */
export type SeatType = "editor" | "viewer";

/** Invoicing (billing schedules, invoices, payments, accounting export) is on Pro and Team. */
export const planHasInvoicing = (plan: PlanId): boolean => plan !== "free";

/** How many editor seats a plan allows; null = no limit. */
export const editorSeatLimit = (plan: PlanId): number | null => PLANS[plan].maxEditors;
