import { useEffect, useState } from "react";
import type { BillingInfo } from "@signal/client";
import { featureLimitText, type PaidFeature } from "@signal/core";
import { track } from "../analytics";
import { api } from "../api";
import { navigate } from "../router";
import { toast } from "../ui/Toast";

let cached: Promise<BillingInfo | null> | null = null;
let cachedAt = 0;

/** The team's billing, fetched once a minute at most and shared by everything that asks. */
export function billingInfo(): Promise<BillingInfo | null> {
  if (!cached || Date.now() - cachedAt > 60_000) {
    cachedAt = Date.now();
    cached = api.billing().catch(() => null);
  }
  return cached;
}

/**
 * Whether the team's plan includes a paid-only feature. True until known, and
 * on servers that don't say (no limits), so nothing flickers shut.
 */
export function usePlanIncludes(feature: PaidFeature): boolean {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let live = true;
    void billingInfo().then((b) => live && setOpen(b?.includes?.[feature] ?? true));
    return () => void (live = false);
  }, [feature]);
  return open;
}

/** What to tell someone who reaches for a paid-only feature on Free. */
export const featureLockedText = (feature: PaidFeature) => featureLimitText(feature);

/** The short mark beside a menu item that Free doesn't include. */
export const PAID_HINT = "Pro";

/** Say a paid-only feature isn't on this plan, with the way to the plans page. */
export function featureLocked(feature: PaidFeature) {
  track("plan_limit_hit", { limit: feature });
  toast(featureLockedText(feature), { label: "See plans", run: () => navigate("/billing") });
}
