import { useEffect, useState, useSyncExternalStore } from "react";
import type { BillingInfo } from "@signal/client";
import { PLANS, featureLimitText, type PaidFeature } from "@signal/core";
import { track } from "../analytics";
import { api } from "../api";
import { desktopApp } from "../desktopApp";
import { navigate } from "../router";
import { onAccountChange } from "../session";
import { confirmDialog } from "../ui/Dialog";
import { toast } from "../ui/Toast";

let cached: Promise<BillingInfo | null> | null = null;
let cachedAt = 0;
/** The latest billing anyone fetched, for the strip at the top of the app. */
let latest: BillingInfo | null = null;
const listeners = new Set<() => void>();

/** Shares billing a page fetched itself, so the strip agrees with it. */
export function shareBilling(b: BillingInfo) {
  cached = Promise.resolve(b);
  cachedAt = Date.now();
  latest = b;
  listeners.forEach((l) => l());
}

onAccountChange(() => {
  cached = null;
  latest = null;
  listeners.forEach((l) => l());
});

/** The team's billing, fetched once a minute at most and shared by everything that asks. */
export function billingInfo(): Promise<BillingInfo | null> {
  if (!cached || Date.now() - cachedAt > 60_000) {
    cachedAt = Date.now();
    const mine: Promise<BillingInfo | null> = api.billing().then(
      (b) => {
        // Not if the team changed, or newer billing arrived, while this was on its way.
        if (cached === mine) shareBilling(b);
        return b;
      },
      () => null,
    );
    cached = mine;
  }
  return cached;
}

/** Fetches billing again: once a minute at most, or right away with `now`. */
export function refreshBilling(now = false) {
  if (now) cached = null;
  return billingInfo();
}

/** The team's billing, kept up to date; null until known, or while `on` is false. */
export function useBilling(on: boolean): BillingInfo | null {
  const info = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => latest,
  );
  useEffect(() => {
    if (on && !info) void billingInfo();
  }, [on, info]);
  return on ? info : null;
}

/** Opens Paddle's customer portal, or with "card" its page for updating the card. */
export async function openBillingPortal(to?: "card") {
  const { url } = await api.billingPortal(to);
  const w = window.open(url, "_blank");
  if (w) w.opener = null;
  // Blocked as a pop-up: go there in this tab. (The Mac app opens the browser and returns no window.)
  else if (!desktopApp()) window.location.assign(url);
}

/** Starts a paused plan again (asks first, since it charges the card), or calls off a cancellation. */
export async function resumePlan(b: BillingInfo) {
  const name = PLANS[b.plan].name;
  if (b.status === "paused") {
    const ok = await confirmDialog({
      title: `Resume ${name}?`,
      body: `A new ${b.interval === "month" ? "monthly" : "yearly"} period starts today, and your card on file is charged for ${b.seats} editor ${b.seats === 1 ? "seat" : "seats"}.`,
      action: "Resume plan",
    });
    if (!ok) return;
  }
  await api.resumePlan();
  const after = await refreshBilling(true);
  if (after?.status !== "past_due") toast(b.status === "paused" ? `${name} is active again.` : `You're keeping ${name}. It renews as before.`);
}

/**
 * Whether the team's plan includes a paid-only feature. True until known, and
 * on servers that don't say (no limits), so nothing flickers shut.
 */
export function usePlanIncludes(feature: PaidFeature): boolean {
  const [open, setOpen] = useState(() => latest?.includes?.[feature] ?? true);
  useEffect(() => {
    let live = true;
    void billingInfo().then((b) => live && setOpen(b?.includes?.[feature] ?? true));
    return () => void (live = false);
  }, [feature]);
  return open;
}

/** What to tell someone who reaches for a feature their plan doesn't have. */
export const featureLockedText = (feature: PaidFeature) => featureLimitText(feature, PLANS[latest?.effective ?? "free"].name);

/** The short mark beside a menu item that Free doesn't include. */
export const PAID_HINT = "Pro";

/** Say a paid-only feature isn't on this plan, with the way to the plans page. */
export function featureLocked(feature: PaidFeature) {
  track("plan_limit_hit", { limit: feature });
  toast(featureLockedText(feature), { label: "See plans", run: () => navigate("/billing") });
}
