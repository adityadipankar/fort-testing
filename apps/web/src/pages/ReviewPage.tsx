import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ApprovalDecision, ApprovalReview } from "@signal/client";
import { designLookup, generateBom, formatMoney, productLookup } from "@signal/core";
import { proposalHtml, type ProposalOrientation } from "@signal/report";
import { nameFileTab } from "../analytics";
import { ApiError, api } from "../api";
import { Canvas, type CanvasControls } from "../editor/Canvas";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";
import { printHtml } from "../ui/printFrame";
import { BomSums, GroupRows, STATUS_LABEL } from "./OptionPage";

const noop = () => {};
/** The client sees the design, not the team's checks. */
const noChecks = { level: new Map(), ports: null, focus: null };

const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * The page a client opens from an approval link (/review/<token>), without an
 * account: the flowmap and its BOM as the team sent them, the proposal PDF,
 * and Approve or Request changes with their name and email.
 */
export function ReviewPage({ token }: { token: string }) {
  const [review, setReview] = useState<ApprovalReview | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"map" | "bom">("map");
  useEffect(() => {
    api.review(token).then(setReview, (e) =>
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and reload the page."),
    );
  }, [token]);
  useEffect(() => {
    if (review) nameFileTab(`Review ${review.snapshot.flowmap.name}`, review.snapshot.project.name);
  }, [review]);

  if (!review)
    return (
      <div className="review-shell">
        <ReviewHeader team="" />
        <div className="empty page">{error || "Loading…"}</div>
      </div>
    );
  const s = review.snapshot;
  return (
    <div className="review-shell">
      <ReviewHeader team={s.team.name} />
      <main className="review-main">
        <section className="review-content">
          <div className="review-title">
            <div className="grow">
              <span className="muted text-caption">
                {[s.project.name, s.project.client, s.room.code || s.room.name].filter(Boolean).join(" · ")}
              </span>
              <h1 className="text-h3">{s.flowmap.name}</h1>
              <span className="muted text-caption">
                Version {review.version} · prepared by {s.preparedBy || s.team.name}
              </span>
            </div>
            <div className="seg" role="tablist" aria-label="What to show">
              <button role="tab" aria-selected={tab === "map"} className={tab === "map" ? "on" : ""} onClick={() => setTab("map")}>
                <Icon name="flow" /> Flowmap
              </button>
              <button role="tab" aria-selected={tab === "bom"} className={tab === "bom" ? "on" : ""} onClick={() => setTab("bom")}>
                <Icon name="bom" /> Bill of materials
              </button>
            </div>
            <ProposalButton review={review} />
          </div>
          {tab === "map" ? <ReviewMap review={review} /> : <ReviewBom review={review} />}
        </section>
        <aside className="review-side">
          <DecisionPanel token={token} review={review} onDone={setReview} />
        </aside>
      </main>
    </div>
  );
}

function ReviewHeader({ team }: { team: string }) {
  return (
    <header className="topbar review-top">
      <BrandMark size={28} neutral />
      <strong className="ellipsis">{team || "Design review"}</strong>
      <div className="grow" />
      <span className="muted text-caption">Design review · no account needed</span>
    </header>
  );
}

function useLookup(review: ApprovalReview) {
  const { design } = review.snapshot.flowmap;
  return useMemo(() => designLookup(design, productLookup(review.snapshot.catalog)), [design, review.snapshot.catalog]);
}

function ReviewMap({ review }: { review: ApprovalReview }) {
  const design = review.snapshot.flowmap.design;
  const lookup = useLookup(review);
  const zoomRef = useRef<CanvasControls | null>(null);
  const empty = !design.objects.length && !design.areas.length && !design.racks.length;
  if (empty) return <div className="empty page">This flowmap is empty.</div>;
  return (
    <div className="review-map">
      <Canvas
        design={design}
        lookup={lookup}
        selection={null}
        readOnly
        picking={null}
        checks={noChecks}
        zoomRef={zoomRef}
        onZoomChange={noop}
        tool="hand"
        select={noop}
        portClick={noop}
        connectPorts={noop}
        moveCableEnd={noop}
        addProduct={noop}
        addPort={noop}
        freeSlot={noop}
        rename={noop}
        onLayout={noop}
      />
      <div className="review-zoom" role="group" aria-label="Zoom">
        <button className="icon-btn" onClick={() => zoomRef.current?.zoomBy(1 / 1.25)} title="Zoom out" aria-label="Zoom out">
          <Icon name="zoomOut" />
        </button>
        <button className="icon-btn" onClick={() => zoomRef.current?.fit()} title="Fit to screen" aria-label="Fit to screen">
          <Icon name="fit" />
        </button>
        <button className="icon-btn" onClick={() => zoomRef.current?.zoomBy(1.25)} title="Zoom in" aria-label="Zoom in">
          <Icon name="zoomIn" />
        </button>
      </div>
    </div>
  );
}

function ReviewBom({ review }: { review: ApprovalReview }) {
  const lookup = useLookup(review);
  const bom = useMemo(() => generateBom(review.snapshot.flowmap.design, lookup, review.snapshot.pricing), [review, lookup]);
  const groups = useMemo(() => {
    const m = new Map<string, typeof bom.lines>();
    for (const l of bom.lines) m.set(l.location, [...(m.get(l.location) ?? []), l]);
    return [...m.entries()];
  }, [bom]);
  return (
    <div className="bom review-bom">
      <table>
        <thead>
          <tr>
            <th className="product">Item</th>
            <th>Brand</th>
            <th>Model</th>
            <th className="num">Qty</th>
            <th>Unit</th>
            <th className="num">Unit price</th>
            <th className="num">Total</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {groups.map(([location, lines]) => (
            <GroupRows key={location} location={location} lines={lines} />
          ))}
          {bom.lines.length === 0 && (
            <tr>
              <td colSpan={8} className="empty">
                Nothing on the bill of materials yet.
              </td>
            </tr>
          )}
        </tbody>
        <BomSums bom={bom} />
      </table>
      <div className="review-total">
        <small className="muted">{bom.taxes.length ? "Total incl. tax" : "Total"}</small>
        <strong className="mono">{bom.grandTotal ? formatMoney(bom.grandTotal) : bom.currencies.join(" + ")}</strong>
      </div>
    </div>
  );
}

function ProposalButton({ review }: { review: ApprovalReview }) {
  const [busy, setBusy] = useState(false);
  const [orientation] = useState<ProposalOrientation>("landscape");
  const s = review.snapshot;
  const download = async () => {
    setBusy(true);
    try {
      await printHtml(
        proposalHtml({
          companyName: s.team.name,
          preparedBy: s.preparedBy,
          project: s.project,
          rooms: [
            {
              name: s.room.name,
              code: s.room.code,
              description: s.room.description,
              sketchRev: s.room.sketchRev,
              survey: s.room.survey,
              flowmaps: [{ name: s.flowmap.name, status: STATUS_LABEL[s.flowmap.status], version: s.flowmap.version, design: s.flowmap.design }],
            },
          ],
          lookup: productLookup(s.catalog),
          pricing: s.pricing,
          orientation,
        }),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="btn" onClick={() => void download()} disabled={busy} title="Download the proposal: sketch, flowmap and bill of materials as a PDF">
      <Icon name="pdf" /> Proposal PDF
    </button>
  );
}

const STATE_TEXT = {
  superseded: "The team has changed this design since they sent this link, so it can't be approved here any more. Ask them for a link to the latest version.",
  revoked: "The team has withdrawn this link. Ask them for a new one if you still need to review the design.",
} as const;

function DecisionPanel({ token, review, onDone }: { token: string; review: ApprovalReview; onDone: (r: ApprovalReview) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<ApprovalDecision | null>(null);

  const decide = useCallback(
    async (decision: ApprovalDecision) => {
      setError("");
      if (!name.trim()) return setError("Enter your name.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Enter a valid email address.");
      if (decision === "changes_requested" && !comment.trim()) return setError("Say what you'd like changed.");
      setBusy(decision);
      try {
        onDone(await api.decide(token, { decision, name: name.trim(), email: email.trim(), comment: comment.trim() || undefined }));
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) api.review(token).then(onDone, noop);
        setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
      } finally {
        setBusy(null);
      }
    },
    [name, email, comment, token, onDone],
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void decide("approved");
  };

  if (review.decision) {
    const ok = review.decision.decision === "approved";
    return (
      <div className="review-panel">
        <span className={`tile review-state ${ok ? "approved" : "changes"}`}>
          <Icon name={ok ? "check" : "comment"} />
        </span>
        <h2 className="text-h4">{ok ? "Approved" : "Changes requested"}</h2>
        <p className="muted">
          {review.decision.name} {ok ? "approved" : "asked for changes to"} version {review.version} on {fmtDate(review.decision.at)}.
          {ok ? " The team has been told and the design is now locked." : " The team has been told and will send an updated version."}
        </p>
        {review.decision.comment && <blockquote className="review-quote">{review.decision.comment}</blockquote>}
      </div>
    );
  }
  if (review.state === "superseded" || review.state === "revoked")
    return (
      <div className="review-panel">
        <span className="tile review-state closed">
          <Icon name="lock" />
        </span>
        <h2 className="text-h4">{review.state === "revoked" ? "Link withdrawn" : "Newer version available"}</h2>
        <p className="muted">{STATE_TEXT[review.state]}</p>
      </div>
    );
  return (
    <form className="review-panel" onSubmit={submit}>
      <h2 className="text-h4">Your decision</h2>
      <p className="muted text-caption">
        Approve version {review.version} as shown, or tell the team what to change. Your name, email, the time and your IP address are recorded with your
        decision and kept for the team by RiggStudio (<a href="https://rigg.design/privacy#clients" target="_blank" rel="noreferrer">privacy</a>).
      </p>
      <div className="field stacked">
        <label htmlFor="rv-name">Your name</label>
        <input id="rv-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </div>
      <div className="field stacked">
        <label htmlFor="rv-email">Email</label>
        <input id="rv-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
      </div>
      <div className="field stacked">
        <label htmlFor="rv-comment">Comments</label>
        <textarea
          id="rv-comment"
          className="textarea"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={4000}
          placeholder="Optional when approving. Required when asking for changes."
        />
      </div>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      <div className="review-actions">
        <button type="button" className="btn" disabled={!!busy} onClick={() => void decide("changes_requested")}>
          {busy === "changes_requested" ? "Sending…" : "Request changes"}
        </button>
        <button type="submit" className="btn primary" disabled={!!busy}>
          <Icon name="check" /> {busy === "approved" ? "Approving…" : "Approve"}
        </button>
      </div>
    </form>
  );
}
