import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ClientProposal } from "@signal/client";
import { palette, print } from "@signal/tokens";
import { ApiError, api } from "../api";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";
import { printHtml } from "../ui/printFrame";

const PX_PER_MM = 96 / 25.4;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
/** The pages on a desk with gaps between them, as in the editor's preview. */
const DESK = `body{background:${palette.print.hatch};padding:${print.space[10]}mm 0;}.page{margin:0 auto ${print.space[10]}mm;}`;

/**
 * The page a client opens from a proposal's link (/p/<token>), without an
 * account: the proposal as it prints, a PDF download, and Accept with their name.
 */
export function ClientProposalPage({ token }: { token: string }) {
  const [data, setData] = useState<ClientProposal | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.clientProposal(token).then(setData, (e) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and reload the page."));
  }, [token]);
  useEffect(() => {
    if (data) document.title = `${data.name} · ${data.project.name}`;
  }, [data]);

  return (
    <div className="review-shell">
      <header className="topbar review-top">
        <BrandMark size={28} neutral />
        <strong className="ellipsis">{data?.company || "Proposal"}</strong>
        <div className="grow" />
        <span className="muted text-caption">Proposal · no account needed</span>
      </header>
      {!data ? (
        <div className="empty page">{error || "Loading…"}</div>
      ) : (
        <main className="review-main">
          <section className="review-content">
            <div className="review-title">
              <div className="grow">
                <span className="muted text-caption">{[data.project.name, data.project.client].filter(Boolean).join(" · ")}</span>
                <h1 className="text-h3">{data.name}</h1>
                <span className="muted text-caption">
                  {data.pageCount} {data.pageCount === 1 ? "page" : "pages"}
                </span>
              </div>
              <DownloadButton html={data.html} />
            </div>
            <Pages html={data.html} widthMm={data.widthMm} />
          </section>
          <aside className="review-side">
            <AcceptPanel token={token} data={data} onDone={setData} />
          </aside>
        </main>
      )}
    </div>
  );
}

function Pages({ html, widthMm }: { html: string; widthMm: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const el = frame.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!d?.head || !width) return;
    if (!d.getElementById("desk")) {
      const st = d.createElement("style");
      st.id = "desk";
      st.textContent = DESK;
      d.head.appendChild(st);
    }
    // Fit a page to the width, with a margin either side; never bigger than life size.
    d.documentElement.style.zoom = String(Math.min(1, (width - 48) / (widthMm * PX_PER_MM)));
  }, [width, widthMm, loaded]);
  return (
    <div className="client-pages">
      <iframe ref={frame} title="Proposal" className="client-pages-frame" srcDoc={html} onLoad={() => setLoaded((n) => n + 1)} />
    </div>
  );
}

function DownloadButton({ html }: { html: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        printHtml(html).finally(() => setBusy(false));
      }}
      title="Save the proposal as a PDF, or print it"
    >
      <Icon name="pdf" /> Download PDF
    </button>
  );
}

/** Initials from a name: "Dana van Reyes" → "DVR". */
const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 4);
/** A YYYY-MM-DD day as words, without moving it a day in a time zone behind UTC. */
const fmtDay = (day: string) => fmtDate(`${day}T12:00:00Z`);

function AcceptPanel({ token, data, onDone }: { token: string; data: ClientProposal; onDone: (d: ClientProposal) => void }) {
  const [name, setName] = useState("");
  const [initials, setInitials] = useState("");
  const [initialsTyped, setInitialsTyped] = useState(false);
  const [email, setEmail] = useState("");
  const [signature, setSignature] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (data.expired && data.validUntil && !(data.accepted && !data.changedSinceAccepted))
    return (
      <div className="review-panel">
        <span className="tile review-state closed">
          <Icon name="clock" />
        </span>
        <h2 className="text-h4">This proposal expired on {fmtDay(data.validUntil)}</h2>
        <p className="muted">It can't be accepted any more. Ask {data.company || "the team"} for an updated proposal.</p>
      </div>
    );

  if (data.accepted && !data.changedSinceAccepted)
    return (
      <div className="review-panel">
        <span className="tile review-state approved">
          <Icon name="check" />
        </span>
        <h2 className="text-h4">Accepted</h2>
        <p className="muted">
          Accepted on {fmtDate(data.accepted.at)} by {data.accepted.name}
          {data.accepted.initials ? ` (${data.accepted.initials})` : ""}. The team has a record of it, and the acceptance page of the PDF carries it.
        </p>
      </div>
    );

  // The team's plan has no online sign-off: the client reads it here and accepts with the team.
  if (data.canAccept === false)
    return (
      <div className="review-panel">
        <h2 className="text-h4">Accepting this proposal</h2>
        <p className="muted">
          To accept it, or to ask for changes, reply to {data.company || "the team that sent it"} directly. You can download it as a PDF to sign.
        </p>
      </div>
    );

  const typedName = name.trim();
  const sig = signature.trim();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!typedName) return setError("Enter your full name.");
    if (!initials.trim()) return setError("Enter your initials.");
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Enter a valid email address, or leave it empty.");
    if (!sig) return setError("Type your name to sign.");
    if (!agreed) return setError("Tick the box to confirm you accept these terms.");
    setBusy(true);
    try {
      onDone(await api.acceptProposal(token, { name: typedName, initials: initials.trim(), email: email.trim() || undefined, signature: sig, agree: true }));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.status === 410)) api.clientProposal(token).then(onDone, () => undefined);
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="review-panel" onSubmit={(e) => void submit(e)}>
      <h2 className="text-h4">{data.accepted ? "Accept the updated proposal" : "Accept proposal"}</h2>
      {data.accepted ? (
        <p className="muted text-caption">
          You accepted this proposal on {fmtDate(data.accepted.at)}. It has changed since: the change order in it lists what's different. Read it, then accept the updated version
          here.
        </p>
      ) : (
        <p className="muted text-caption">
          Read the proposal and the terms below, then sign here{data.project.client ? ` for ${data.project.client}` : ""}. Your name, initials, the time and your IP address are
          recorded with your acceptance and kept for {data.company || "the team that sent it"} by RiggStudio (<a href="https://rigg.design/privacy#clients" target="_blank" rel="noreferrer">privacy</a>).
        </p>
      )}
      {data.validUntil && <p className="text-caption">Valid until {fmtDay(data.validUntil)}</p>}
      <div className="cp-terms">
        <h3 className="text-label">Terms</h3>
        <div className="cp-terms-text" dangerouslySetInnerHTML={{ __html: data.termsHtml }} />
      </div>
      <div className="field stacked">
        <label htmlFor="cp-name">Full name</label>
        <input
          id="cp-name"
          className="input"
          autoComplete="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!initialsTyped) setInitials(initialsOf(e.target.value));
          }}
          maxLength={200}
        />
      </div>
      <div className="cp-pair">
        <div className="field stacked">
          <label htmlFor="cp-initials">Initials</label>
          <input
            id="cp-initials"
            className="input"
            value={initials}
            onChange={(e) => (setInitials(e.target.value.toUpperCase()), setInitialsTyped(true))}
            maxLength={8}
            autoComplete="off"
          />
        </div>
        <div className="field stacked">
          <label htmlFor="cp-email">Email (optional)</label>
          <input id="cp-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} />
        </div>
      </div>
      <div className="field stacked">
        <label htmlFor="cp-sign">Signature</label>
        <input id="cp-sign" className="input" placeholder="Type your name to sign" value={signature} onChange={(e) => setSignature(e.target.value)} maxLength={200} autoComplete="off" />
        <div className={`cp-signature${sig ? "" : " empty"}`} aria-hidden="true">
          {sig || "Your signature"}
        </div>
      </div>
      <label className="check-label">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />I accept these terms
      </label>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      <div className="review-actions">
        <button type="submit" className="btn primary" disabled={busy || !agreed || !typedName || !initials.trim() || !sig}>
          <Icon name="check" /> {busy ? "Accepting…" : "Accept and sign"}
        </button>
      </div>
    </form>
  );
}
