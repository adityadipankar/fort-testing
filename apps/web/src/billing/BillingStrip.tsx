import type { BillingInfo } from "@signal/client";
import { PLANS, billingNotice, type BillingNotice } from "@signal/core";
import { useEffect, useState } from "react";
import { ApiError } from "../api";
import { VerifyBanner } from "../pages/RecoverPages";
import { navigate, useLocation } from "../router";
import { useSession } from "../session";
import { TopStrip } from "../ui/TopStrip";
import { openBillingPortal, refreshBilling, resumePlan, useBilling } from "./plan";

const when = (days: number) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

/** What the strip says and what its button is called. */
export function stripText(n: BillingNotice): { text: string; action: string } {
  switch (n.kind) {
    case "payment-failed":
      return { text: `Your last payment for ${PLANS[n.plan].name} didn't go through. Update your card to keep your plan.`, action: "Update card" };
    case "paused":
      return { text: `Your ${PLANS[n.plan].name} plan is paused. Resume it to get everything on ${PLANS[n.plan].name} back.`, action: "Resume plan" };
    case "trial-ending":
      return {
        text: `Your free ${PLANS[n.plan].name} trial ends ${when(n.days)}. After that your team is on Free, with ${PLANS.free.maxEditors} editor and ${PLANS.free.maxProjects} active projects.`,
        action: "Upgrade",
      };
    case "plan-ending":
      return { text: `Your ${PLANS[n.plan].name} plan ends ${when(n.days)}. After that your team is on Free.`, action: `Keep ${PLANS[n.plan].name}` };
    case "trial-ended":
      return { text: "Your free trial has ended and your team is now on Free. All your work is still here.", action: "Upgrade" };
    case "plan-ended":
      return { text: "Your paid plan has ended and your team is now on Free. All your work is still here.", action: "Upgrade" };
  }
}

/** Failures stay until they're fixed; the rest can be closed. */
export const canClose = (n: BillingNotice) => n.kind !== "payment-failed" && n.kind !== "paused";

/**
 * What closing a strip remembers. A countdown comes back the next day; "has
 * ended" stays closed for that ending.
 */
export const closeKey = (n: BillingNotice, teamId: string, info: Pick<BillingInfo, "trialEndsAt" | "endedAt">) =>
  `${teamId}:${n.kind}:${"days" in n ? n.days : ((n.kind === "plan-ended" ? info.endedAt : info.trialEndsAt) ?? "")}`;

const STORE = "rigg.billingStripClosed";
const readClosed = () => {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
};

/**
 * The one strip above the app: billing news for the people who can act on it
 * (owners and admins), otherwise the reminder to confirm the email address.
 */
export function TopStrips() {
  const session = useSession();
  const { path } = useLocation();
  const manages = !!session && session.role !== "member";
  const info = useBilling(manages);
  const [closed, setClosed] = useState(readClosed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const notice = manages && info?.enabled && info.canManage ? billingNotice(info) : null;
  const kind = notice?.kind;
  useEffect(() => setError(""), [kind]);
  // Closed in another tab.
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === STORE && setClosed(e.newValue);
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  // Back from Paddle's page, or a tab left open overnight.
  useEffect(() => {
    if (!manages) return;
    const check = () => {
      if (document.visibilityState === "visible") void refreshBilling(kind === "payment-failed" || kind === "paused");
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    const timer = setInterval(check, 3_600_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      clearInterval(timer);
    };
  }, [manages, kind]);

  if (!session) return null;
  if (!notice || !info) return <VerifyBanner />;
  const { text, action } = stripText(notice);
  const toPlans = action === "Upgrade";
  const key = closeKey(notice, session.team.id, info);
  // Plan and billing already says these, and it's where Upgrade goes.
  if ((canClose(notice) && closed === key) || (toPlans && path === "/billing")) return <VerifyBanner />;

  const run = async () => {
    if (toPlans) return navigate("/billing");
    setBusy(true);
    setError("");
    try {
      if (notice.kind === "payment-failed") await openBillingPortal("card");
      else await resumePlan(info);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    try {
      localStorage.setItem(STORE, key);
    } catch {
      /* private mode: closed for this tab only */
    }
    setClosed(key);
  };
  return (
    <TopStrip tone={canClose(notice) ? "warning" : "error"} error={error} action={{ label: action, busy, run: () => void run() }} onClose={canClose(notice) ? close : undefined}>
      {text}
    </TopStrip>
  );
}
