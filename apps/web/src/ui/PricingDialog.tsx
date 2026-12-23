import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectPricingInfo } from "@signal/client";
import { exchangeRate, rateText, taxLabel, type Pricing } from "@signal/core";
import { api } from "../api";
import { useSession } from "../session";
import { navigate } from "../router";
import { CurrencySelect } from "./CurrencySelect";
import { Icon } from "./Icon";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

type Request = { projectId: string; canEdit: boolean; onSaved?: (p: Pricing) => void };
let open: ((r: Request) => void) | null = null;

/** Open the project's Currency and tax dialog (a BOM's name menu, gallery header, project card menu). */
export function editProjectPricing(projectId: string, canEdit = true, onSaved?: (p: Pricing) => void) {
  open?.({ projectId, canEdit, onSaved });
}

/** Mount once (in App): renders the dialog when something asks for it. */
export function PricingHost() {
  const [req, setReq] = useState<Request | null>(null);
  useEffect(() => {
    open = setReq;
    return () => {
      open = null;
    };
  }, []);
  const close = useCallback(() => setReq(null), []);
  return req ? <PricingDialog {...req} onClose={close} /> : null;
}

/** "USD · VAT 20%": a project's pricing in a few words. */
export function pricingText(p: Pricing) {
  return [p.currency, ...p.taxes.map(taxLabel)].join(" · ");
}

/**
 * A project's currency and taxes. The currency is what every BOM in the project
 * is shown in (prices in other currencies convert at the team's rates); the
 * taxes are picked from the team's tax rates.
 */
function PricingDialog({ projectId, canEdit, onSaved, onClose }: Request & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const isAdmin = useSession()?.role !== "member"; // the team's rates are theirs to change
  useExitAnimation(ref);
  const [info, setInfo] = useState<ProjectPricingInfo | null>(null);
  const [currency, setCurrency] = useState("");
  const [taxIds, setTaxIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projectPricing(projectId).then(
      (i) => {
        setInfo(i);
        setCurrency(i.project.currency ?? "");
        setTaxIds(new Set(i.resolved.taxes.map((t) => t.id)));
      },
      () => setError("Couldn't load the project's pricing. Check the connection and try again."),
    );
  }, [projectId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const team = info?.team;
  const shown = currency || team?.currency || "";
  const noRate = team && shown !== team.currency && !team.exchangeRates[shown];
  const defaults = new Set(team?.taxRates.filter((t) => t.default).map((t) => t.id));
  const sameAsDefaults = taxIds.size === defaults.size && [...taxIds].every((id) => defaults.has(id));
  const toggle = (id: string) =>
    setTaxIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    if (!info) return;
    setBusy(true);
    setError("");
    try {
      // Picks that match the team's defaults aren't stored, so the project follows later changes to them.
      const pricing = await api.setProjectPricing(projectId, { ...(currency ? { currency } : {}), ...(sameAsDefaults ? {} : { taxIds: [...taxIds] }) });
      onSaved?.(pricing);
      toast(`Prices now in ${pricingText(pricing)}`);
      onClose();
    } catch {
      setError("Couldn't save. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="pricing-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="pricing-title" className="text-h4 ellipsis">
              Currency and tax
            </h2>
            <span className="muted text-caption">For every bill of materials in this project, its exports and its proposal.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {!info || !team ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            <div className="proposal-row">
              <span className="proposal-label">Currency</span>
              <CurrencySelect value={currency} onChange={setCurrency} disabled={!canEdit} extra={`Team currency (${team.currency})`} />
            </div>
            {noRate ? (
              <p className="pricing-note warn text-caption">
                Your team has no exchange rate for {shown} yet, so prices in {team.currency} can't be converted. Add one under Team, Pricing.
              </p>
            ) : shown !== team.currency ? (
              <p className="pricing-note muted text-caption">
                Converted at the team's rate: 1 {shown} = {rateText(exchangeRate({ base: team.currency, rates: team.exchangeRates }, shown, team.currency) ?? 1)} {team.currency}.
              </p>
            ) : null}

            <div className="proposal-row pricing-taxes">
              <span className="proposal-label">Taxes</span>
              {team.taxRates.length ? (
                <div className="proposal-checks">
                  {team.taxRates.map((t) => (
                    <label key={t.id} className="check-label">
                      <input type="checkbox" checked={taxIds.has(t.id)} disabled={!canEdit} onChange={() => toggle(t.id)} />
                      {taxLabel(t)}
                      {t.default && <span className="faint text-caption">default</span>}
                    </label>
                  ))}
                </div>
              ) : (
                <span className="muted text-caption grow">Your team hasn't set any tax rates. Owners and admins add them under Team, Pricing.</span>
              )}
            </div>

            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <div className="proposal-foot">
              {isAdmin && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    onClose();
                    navigate("/team");
                  }}
                >
                  Team rates
                </button>
              )}
              <span className="grow" />
              <button type="button" className="btn" onClick={onClose}>
                {canEdit ? "Cancel" : "Close"}
              </button>
              {canEdit && (
                <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
                  {busy ? "Saving…" : "Save"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
