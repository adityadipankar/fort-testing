import type { BillingInfo, BillingInterval } from "@signal/client";
import { LAUNCH_OFFER, PAID_PLANS, PLANS, firstYearPrice, usd, yearlySaving, type PlanId } from "@signal/core";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { openBillingPortal, resumePlan, shareBilling } from "../billing/plan";
import { loadPaddle } from "../paddle";
import { trackPurchase } from "../analytics";
import { linkProps } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { confirmDialog } from "../ui/Dialog";

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
/** Whole days left until `s`, at least 1 while it's still ahead. */
const daysLeft = (s: string | null) => (s ? Math.max(1, Math.ceil((new Date(s).getTime() - Date.now()) / 86_400_000)) : 0);
const usageLine = (used: number, max: number | null) => (max === null ? `${used}` : `${used} of ${max}`);

/** Plan and billing: the team's plan, what it uses, and checkout through Paddle. */
export function BillingPage() {
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const [error, setError] = useState("");
  const [interval, setInterval_] = useState<BillingInterval>("year");
  const [busy, setBusy] = useState<PlanId | "portal" | "resume" | "">("");

  const load = useCallback(async () => {
    try {
      const b = await api.billing();
      setInfo(b);
      shareBilling(b);
      if (b.interval) setInterval_(b.interval);
      return b;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load billing.");
      return null;
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** Paddle tells the page when checkout succeeds; the webhook updates the plan a moment later. */
  const awaitUpgrade = useCallback(async () => {
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const b = await load();
      if (b && b.effective !== "free" && !b.trialing) return toast(`You're on ${PLANS[b.effective].name}. Thanks for supporting RiggStudio.`);
    }
    toast("Payment received. Your plan will update in a minute or two.");
  }, [load]);

  // Back from the checkout page (rigg.design/checkout) after paying.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has("paid")) return;
    history.replaceState(history.state, "", location.pathname);
    void awaitUpgrade();
  }, [awaitUpgrade]);

  const run = async (what: typeof busy, f: () => Promise<unknown>) => {
    setError("");
    setBusy(what);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy("");
    }
  };

  const choose = (plan: Exclude<PlanId, "free">) =>
    run(plan, async () => {
      if (!info?.checkout) return;
      if (info.hasSubscription) {
        if (!(await confirmDialog({ title: `Switch to ${PLANS[plan].name}?`, body: `Billed ${interval === "year" ? "yearly" : "monthly"}. The difference is prorated.`, action: "Switch plan" }))) return;
        await api.changePlan(plan, interval);
        await load();
        toast(`Switched to ${PLANS[plan].name}.`);
        return;
      }
      // Paddle makes the checkout; it's paid on rigg.design/checkout, which brings the buyer back here.
      const { url } = await api.startCheckout(plan, interval);
      window.location.assign(url);
    });

  const portal = () =>
    run("portal", () => openBillingPortal());

  const resume = () =>
    run("resume", async () => {
      if (!info) return;
      await resumePlan(info);
      await load();
    });

  const current = info?.effective ?? "free";
  const trialing = !!info?.trialing;
  return (
    <div className="page-narrow billing-page">
      <div className="row page-narrow-head">
        <a className="icon-btn" title="Back to the dashboard" {...linkProps("/")}>
          <Icon name="back" />
        </a>
        <h1 className="grow text-h2">Plan and billing</h1>
        <AccountMenu />
      </div>
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      {!info && !error && <div className="empty">Loading…</div>}
      {info && (
        <>
          {info.checkout?.environment === "sandbox" && (
            <p className="billing-note warn mb-lg">Test mode: checkout uses Paddle's sandbox, and no real payments are taken.</p>
          )}
          <div className="card-block">
            <div className="row">
              <h3 className="grow">
                {PLANS[current].name} plan
                {trialing ? (
                  <span className="chip billing-chip match">Free trial</span>
                ) : (
                  info.interval && current !== "free" && <span className="chip billing-chip">{info.interval === "year" ? "Yearly" : "Monthly"}</span>
                )}
              </h3>
              {info.canManage && info.hasSubscription && (info.cancelAt || info.status === "paused") && (
                <button className="btn primary" disabled={busy !== ""} onClick={() => void resume()}>
                  {info.status === "paused" ? "Resume plan" : `Keep ${PLANS[info.plan].name}`}
                </button>
              )}
              {info.canManage && info.hasSubscription && (
                <button className="btn" disabled={busy === "portal"} onClick={() => void portal()}>
                  {busy === "portal" ? "Opening…" : "Manage billing"}
                </button>
              )}
            </div>
            <div className="billing-usage">
              <div>
                <div className="faint text-caption">Editor seats</div>
                <div className="text-body">{usageLine(info.usage.editors, info.editorSeats?.limit ?? info.limits.editors)}</div>
              </div>
              {info.editorSeats && (
                <div>
                  <div className="faint text-caption">Viewer seats (free)</div>
                  <div className="text-body">{info.editorSeats.viewers}</div>
                </div>
              )}
              <div>
                <div className="faint text-caption">Active projects</div>
                <div className="text-body">{usageLine(info.usage.projects, info.limits.projects)}</div>
              </div>
              {info.usage.proposalsThisMonth !== undefined && (
                <div>
                  <div className="faint text-caption">Proposals this month</div>
                  <div className="text-body">{usageLine(info.usage.proposalsThisMonth, info.limits.proposalsPerMonth ?? null)}</div>
                </div>
              )}
              {trialing && (
                <div>
                  <div className="faint text-caption">Trial ends</div>
                  <div className="text-body">{fmtDate(info.trialEndsAt)}</div>
                </div>
              )}
              {current !== "free" && !trialing && (
                <div>
                  <div className="faint text-caption">{info.cancelAt ? "Ends" : "Renews"}</div>
                  <div className="text-body">{fmtDate(info.cancelAt ?? info.currentPeriodEnd) || "—"}</div>
                </div>
              )}
            </div>
            {info.status === "past_due" && (
              <p className="billing-note warn">The last payment didn't go through. Paddle will try again; update the card in Manage billing to keep {PLANS[current].name}.</p>
            )}
            {info.cancelAt && <p className="billing-note">Your plan is canceled and moves to Free on {fmtDate(info.cancelAt)}. Everything you made stays, and you can still open and export it.</p>}
            {trialing && (
              <p className="billing-note">
                {daysLeft(info.trialEndsAt)} {daysLeft(info.trialEndsAt) === 1 ? "day" : "days"} left of your free {PLANS[current].name} trial, no card needed. When it
                ends your team moves to Free unless you upgrade: nothing is deleted or locked, you just can't add more than Free allows.
              </p>
            )}
            {current !== "free" && !trialing && <p className="billing-note">
                You pay for {info.seats} editor {info.seats === 1 ? "seat" : "seats"}. Giving someone an editor seat, moving them to a free viewer seat, or removing them changes this automatically,
                prorated. <a className="link-btn" {...linkProps("/team")}>Manage seats</a>
              </p>}
          </div>

          {!info.enabled && <p className="billing-note mb-lg">Paid plans open soon. Everything is free during early access.</p>}
          {info.enabled && !info.canManage && <p className="billing-note mb-lg">Ask a team owner or admin to change the plan.</p>}

          <div className="row billing-interval">
            <div className="seg" role="radiogroup" aria-label="Billing period">
              {(["month", "year"] as const).map((i) => (
                <button key={i} role="radio" aria-checked={interval === i} className={interval === i ? "on" : ""} onClick={() => setInterval_(i)}>
                  {i === "month" ? "Monthly" : `Yearly, save up to ${Math.max(...PAID_PLANS.map(yearlySaving))}%`}
                </button>
              ))}
            </div>
          </div>
          {info.offer && (
            <p className="billing-note billing-offer">
              Launch offer: {info.offer.percent}% off your first year when you pay yearly, until {LAUNCH_OFFER.lastDay}. It comes off at checkout, and the plan renews at the full price.
            </p>
          )}

          <div className="plan-grid">
            {(["free", ...PAID_PLANS] as const).map((id) => {
              const p = PLANS[id];
              // During the trial no plan is paid for yet, so every paid plan offers Upgrade.
              const isCurrent = !trialing && id === current && (id === "free" || info.interval === interval);
              return (
                <div key={id} className={`plan-card${id === current ? " current" : ""}`}>
                  <div className="row">
                    <h3 className="grow text-h3">{p.name}</h3>
                    {id === current && <span className="chip match">{trialing ? "On trial" : "Current"}</span>}
                  </div>
                  <div className="plan-price">
                    <span className="text-h2">${p.price[interval]}</span>
                    <span className="faint text-caption">{id === "free" ? "forever" : `per editor / month${interval === "year" ? ", billed yearly" : ""}`}</span>
                  </div>
                  {info.offer && id !== "free" && interval === "year" && (
                    <p className="text-body-sm">
                      {usd(firstYearPrice(id))} for your first year, then {usd(p.price.year)}
                    </p>
                  )}
                  <p className="muted text-caption">{p.blurb}</p>
                  <ul className="plan-features">
                    {p.features.map((f) => (
                      <li key={f}>
                        <Icon name="check" size="xs" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  {id === "free" ? (
                    current !== "free" && info.canManage && info.hasSubscription ? (
                      <button className="btn" onClick={() => void portal()}>
                        Cancel in Manage billing
                      </button>
                    ) : null
                  ) : (
                    // A paused plan is resumed (above) before it can be switched.
                    info.canManage &&
                    info.checkout &&
                    info.status !== "paused" && (
                      <button className={`btn${isCurrent ? "" : " primary"}`} disabled={isCurrent || busy !== ""} onClick={() => void choose(id)}>
                        {isCurrent ? "Your plan" : busy === id ? "Opening…" : current === "free" || trialing ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
          <p className="faint text-caption billing-foot">
            Viewers and clients are always free. Prices in US dollars. Depending on your country, sales tax, VAT or GST is included in the price or added at checkout. Payments are handled by Paddle, our reseller.
          </p>
        </>
      )}
    </div>
  );
}

/** Where the app lives, for sending buyers back after checkout on the website's host. */
const appOrigin = () => (location.hostname === "rigg.design" ? "https://app.rigg.design" : "");

/**
 * Pays a Paddle checkout (?_ptxn=…), signed out or in. Served at /checkout and
 * /pay on rigg.design (the domain Paddle approved) and on the app's host.
 * /checkout is where Upgrade sends buyers, and returns them to Plan and billing;
 * /pay is Paddle's "default payment link" for emailed invoices and card updates.
 */
export function PayPage({ returnToApp = false }: { returnToApp?: boolean }) {
  const [msg, setMsg] = useState("Opening checkout…");
  useEffect(() => {
    api
      .paddleJs()
      .then((cfg) => {
        if (!cfg) return setMsg("Payments aren't set up yet.");
        return loadPaddle(cfg, (e) => {
          if (e.name !== "checkout.completed") return;
          trackPurchase(e.data);
          if (!returnToApp) return setMsg("Thanks, your payment went through. You can close this page.");
          setMsg("Thanks, your payment went through. Taking you back to RiggStudio…");
          setTimeout(() => window.location.assign(`${appOrigin()}/billing?paid=1`), 1500);
        }).then(() => {
          if (!new URLSearchParams(location.search).has("_ptxn")) setMsg("Nothing to pay here. Open the link from your email again.");
        });
      })
      .catch(() => setMsg("Couldn't load the checkout. Check the connection and try again."));
  }, [returnToApp]);
  return <div className="empty">{msg}</div>;
}
