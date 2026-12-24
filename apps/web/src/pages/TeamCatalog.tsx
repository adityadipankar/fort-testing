import type { CatalogSharingInfo, TeamInfo } from "@signal/client";
import { CATALOG_TERMS_VERSION, CATEGORY_LABEL, type CatalogFacts } from "@signal/core";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { linkProps } from "../router";
import { factsText, factsType } from "../ui/catalogFacts";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** What is shared for one item, word for word. */
function FactsPreview({ facts }: { facts: CatalogFacts }) {
  const rows: [string, string][] = [
    ["Brand", facts.brand],
    ["Model", facts.model],
    ["Category", CATEGORY_LABEL[facts.category ?? "accessory"]],
    ["Type", factsType(facts)],
    ["Details", factsText(facts)],
    ["Port names", (facts.ports ?? []).map((p) => p.name).join(", ")],
    ["Data sheet", facts.source?.url ?? ""],
  ];
  return (
    <dl className="rc-preview">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/**
 * Team > Settings: share the team's product facts with the Rigg catalog.
 * Off until an owner or admin reads what is shared and agrees. Turning it off
 * takes back everything at once. Hidden while the catalog is switched off,
 * unless the team still shares.
 */
export function CatalogSharingBlock({ teamName, members }: { teamName: string; members: TeamInfo["members"] }) {
  const [info, setInfo] = useState<CatalogSharingInfo | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => void api.catalogSharing().then(setInfo, () => setInfo(null)), []);
  if (!info || (!info.available && !info.sharing)) return null;

  const stop = async () => {
    const ok = await confirmDialog({
      title: "Stop sharing with the Rigg catalog?",
      body: "Everything your team shared leaves the Rigg catalog now. Teams that already added a product to their own team catalog keep their copy.",
      action: "Stop sharing",
      danger: true,
    });
    if (!ok) return;
    api.setCatalogSharing({ on: false }).then(
      (next) => (setInfo(next), toast("Your team's facts are out of the Rigg catalog.")),
      () => toast("Couldn't stop sharing. Check the connection and try again."),
    );
  };

  const by = info.sharing && members.find((m) => m.id === info.sharing!.by);
  return (
    <div className="card-block">
      <div className="row">
        <h3 className="grow">Rigg catalog</h3>
        <span className={`chip ${info.sharing ? "ok" : ""}`}>{info.sharing ? "Sharing" : "Not sharing"}</span>
      </div>
      <p className="muted text-caption">
        {info.sharing
          ? `Product facts for ${plural(info.shareable, "catalog item")} are shared, and follow every change to your team catalog. Your prices, costs and supplier terms stay private.`
          : "The Rigg catalog is product facts that teams choose to share: ports, power, size. Any team can use it. You can share yours too. Your prices, costs and supplier terms stay private."}
      </p>
      {info.sharing && (
        <p className="muted text-caption">
          Turned on {new Date(info.sharing.since).toLocaleDateString(undefined, { dateStyle: "medium" })}
          {by ? ` by ${by.name || by.email}` : ""}.{" "}
          {info.privateIds.length > 0 && `${plural(info.privateIds.length, "item")} kept out. `}
          To keep an item out, use its menu in the{" "}
          <a className="link-btn" {...linkProps("/library")}>
            team catalog
          </a>
          .
        </p>
      )}
      <div className="row rc-stop">
        {info.sharing ? (
          <button type="button" className="btn" onClick={() => void stop()}>
            Stop sharing
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            Share product facts…
          </button>
        )}
      </div>
      {asking && (
        <ShareFactsDialog
          info={info}
          teamName={teamName}
          onClose={() => setAsking(false)}
          onShared={(next) => {
            setInfo(next);
            setAsking(false);
            toast("Your team now shares product facts with the Rigg catalog.");
          }}
        />
      )}
    </div>
  );
}

/** What is shared, what never is, one of the team's own items as others would see it, and the agreement. */
function ShareFactsDialog({ info, teamName, onClose, onShared }: { info: CatalogSharingInfo; teamName: string; onClose: () => void; onShared: (next: CatalogSharingInfo) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  const share = async () => {
    setBusy(true);
    setError("");
    try {
      onShared(await api.setCatalogSharing({ on: true, terms: CATALOG_TERMS_VERSION }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't turn it on. Check the connection and try again.");
      setBusy(false);
    }
  };
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={() => !busy && onClose()}>
      <div className="modal merge-modal" role="dialog" aria-modal="true" aria-labelledby="share-facts-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="share-facts-title" className="text-h4 grow">
            Share product facts
          </h2>
          {CATALOG_TERMS_VERSION.startsWith("draft") && <span className="chip warn">Draft wording</span>}
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={busy}>
            <Icon name="close" />
          </button>
        </div>
        <div className="rc-lists">
          <div>
            <h3 className="text-label">Shared</h3>
            <ul>
              <li>Brand, model, category and type</li>
              <li>Ports, rack units, screen size</li>
              <li>Power, PoE and weight</li>
              <li>Data sheet links on the maker's own site</li>
            </ul>
          </div>
          <div>
            <h3 className="text-label">Never shared</h3>
            <ul>
              <li>Prices, costs, margins and discounts</li>
              <li>Suppliers, part numbers and price lists</li>
              <li>Item names, descriptions and labor</li>
              <li>Projects, clients, or your team's name</li>
            </ul>
          </div>
        </div>
        {info.example ? (
          <div className="rc-example">
            <span className="muted text-caption">What other teams would see for one of your items:</span>
            <FactsPreview facts={info.example} />
          </div>
        ) : (
          <span className="muted text-caption">Nothing in your team catalog can be shared yet. An item needs a brand and a model.</span>
        )}
        <span className="muted text-caption">
          {info.shareable > 0 ? `${plural(info.shareable, "catalog item")} will be shared now, and new ones as you save or import them. ` : ""}
          A brand Rigg doesn't know shows only once another team has the same product. You can stop at any time, and what you shared leaves the Rigg catalog. Copies other teams already added to their own team catalogs stay with them.
        </span>
        <label className="check-label">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I can agree to this for {teamName}, and we're allowed to share these facts.</span>
        </label>
        {error && <div className="pattern-error text-caption">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={() => void share()} disabled={busy || !agreed}>
            Share product facts
          </button>
        </div>
      </div>
    </div>
  );
}
