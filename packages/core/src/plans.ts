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
  /** Active projects (not in the Trash); null = no limit. */
  maxProjects: number | null;
  /** New proposals a team can start per calendar month (UTC); null = no limit. See PROPOSAL_MONTH. */
  maxProposalsPerMonth: number | null;
  /** Proposals carry a small "Made with Rigg" mark. */
  madeWithMark: boolean;
  /** Which of the paid-only features the plan includes. */
  includes: Record<PaidFeature, boolean>;
  features: string[];
}

/**
 * Features kept for paid plans: the ones that touch money, and drawings for
 * other tools. A team on Free
 * still sees what it already made with them (nothing is hidden or locked);
 * it just can't use them for new work.
 */
export type PaidFeature = "costMargin" | "priceListImport" | "signedAcceptance" | "invoicing" | "advancedExport";

export const PAID_FEATURES: Record<PaidFeature, { name: string; /** What it lets you do, for the upgrade message. */ does: string }> = {
  costMargin: { name: "Cost and margin", does: "track cost and margin on products" },
  priceListImport: { name: "Price-list import", does: "import supplier price lists" },
  signedAcceptance: { name: "Client sign-off", does: "let clients accept and sign proposals online" },
  invoicing: { name: "Invoicing", does: "send invoices" },
  advancedExport: { name: "Advanced export", does: "export to AutoCAD, Visio, HTML and XML, and set the size, margin and paper" },
};

/**
 * Drawing formats that need the "advancedExport" feature. PNG, JPEG, SVG and
 * the PDF sheet are on every plan with their default settings; so are the BOM
 * and cable schedule as CSV and Excel.
 */
export const ADVANCED_EXPORT_FORMATS: ReadonlySet<string> = new Set(["dxf", "vsdx", "html", "xml"]);

/** Every paid-only feature on: the paid plans, and any team while limits are off. */
export const ALL_PAID: Record<PaidFeature, boolean> = { costMargin: true, priceListImport: true, signedAcceptance: true, invoicing: true, advancedExport: true };

export const PLANS: Record<PlanId, PlanInfo> = {
  free: {
    id: "free",
    name: "Free",
    blurb: "For trying RiggStudio on a real job",
    price: { month: 0, year: 0 },
    maxEditors: 1,
    maxProjects: 3,
    maxProposalsPerMonth: 3,
    madeWithMark: true,
    includes: { costMargin: false, priceListImport: false, signedAcceptance: false, invoicing: false, advancedExport: false },
    features: [
      "1 editor",
      "3 active projects",
      "3 proposals a month",
      "Site surveys, flowmaps and BOMs",
      "Rigg Survey phone app",
      "Unlimited viewers and clients",
      "PDF, PNG and CSV export",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    blurb: "For designers and small integrators",
    price: { month: 36, year: 29 },
    maxEditors: 10,
    maxProjects: null,
    maxProposalsPerMonth: null,
    madeWithMark: false,
    includes: ALL_PAID,
    features: [
      "Unlimited projects and proposals",
      "Up to 10 editors",
      "Cost, margin and supplier price lists",
      "Client sign-off on proposals",
      "AutoCAD, Visio, HTML and XML export",
      "Live co-editing and comments",
      "Branded proposals, no Rigg mark",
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
    maxProposalsPerMonth: null,
    madeWithMark: false,
    includes: ALL_PAID,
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

/** What the billing strip at the top of the app says. The first two stay until they're fixed. */
export type BillingNotice =
  | { kind: "payment-failed" | "paused"; plan: PaidPlanId }
  /** `days`: calendar days until it ends, 0 = today. */
  | { kind: "trial-ending" | "plan-ending"; plan: PaidPlanId; days: number }
  | { kind: "trial-ended" | "plan-ended" };

/** The strip appears this many days before a trial or cancelled plan ends, the day the reminder email goes out. */
export const BILLING_NOTICE_DAYS = TRIAL_REMINDER_DAYS;
/** ...and for this many days after a team has dropped to Free. */
export const BILLING_ENDED_DAYS = 14;

/** What a team's owners and admins should be told about its billing now, most urgent first, or null. */
export function billingNotice(
  b: {
    plan: PlanId;
    effective: PlanId;
    status: string | null;
    trialing: boolean;
    trialEndsAt: string | null;
    cancelAt: string | null;
    /** When the subscription was canceled, once it has been. */
    endedAt?: string | null;
  },
  now: Date = new Date(),
): BillingNotice | null {
  const DAY = 86_400_000;
  const until = (s: string) => new Date(s).getTime() - now.getTime();
  const soon = (s: string | null) => !!s && until(s) > 0 && until(s) <= BILLING_NOTICE_DAYS * DAY;
  const recent = (s: string | null | undefined) => !!s && until(s) <= 0 && until(s) > -BILLING_ENDED_DAYS * DAY;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = (s: string) => Math.round((midnight(new Date(s)) - midnight(now)) / DAY);

  if (b.plan !== "free") {
    if (b.status === "past_due") return { kind: "payment-failed", plan: b.plan };
    if (b.status === "paused") return { kind: "paused", plan: b.plan };
    if (b.effective !== "free" && !b.trialing && soon(b.cancelAt)) return { kind: "plan-ending", plan: b.plan, days: days(b.cancelAt!) };
  }
  // A tab left open past the end still holds trialing: true, so the date decides, not the flag.
  if (b.trialing && soon(b.trialEndsAt)) return { kind: "trial-ending", plan: TRIAL_PLAN, days: days(b.trialEndsAt!) };
  if (b.effective !== "free" && !b.trialing) return null;
  if (b.status === "canceled" && !b.trialing && recent(b.endedAt)) return { kind: "plan-ended" };
  if (!b.status && recent(b.trialEndsAt)) return { kind: "trial-ended" };
  return null;
}

/**
 * Seats in a team, like Figma's: an editor seat (billed) changes designs; a
 * viewer seat (free) opens projects and comments. Owners and admins always
 * have an editor seat.
 */
export type SeatType = "editor" | "viewer";

/** Invoicing (billing schedules, invoices, payments, accounting export) is on Pro and Team. */
export const planHasInvoicing = (plan: PlanId): boolean => planIncludes(plan, "invoicing");

/** How many editor seats a plan allows; null = no limit. */
export const editorSeatLimit = (plan: PlanId): number | null => PLANS[plan].maxEditors;

/** Whether a plan includes one of the paid-only features. */
export const planIncludes = (plan: PlanId, feature: PaidFeature): boolean => PLANS[plan].includes[feature];

/**
 * The month a proposal counts against: its calendar month in UTC, as
 * "2026-12". The monthly allowance starts again at 00:00 UTC on the 1st.
 */
export const proposalMonth = (at: Date = new Date()): string => at.toISOString().slice(0, 7);

/** When the month that `at` falls in ends (00:00 UTC on the next 1st), when the allowance starts again. */
export const proposalMonthEnd = (at: Date = new Date()): Date => new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));

/** What a team on a plan without a paid-only feature is told: what it is, where it is, and that nothing it has is lost. */
export const featureLimitText = (feature: PaidFeature, planName: string = PLANS.free.name) =>
  `${PAID_FEATURES[feature].name} is on the Pro and Team plans, not ${planName}. Upgrade to ${PAID_FEATURES[feature].does}. Anything you already have stays as it is.`;
