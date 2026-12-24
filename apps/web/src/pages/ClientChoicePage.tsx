import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { ClientChoice } from "@signal/client";
import { BASE_TIER, choiceChanges, choiceTotals, formatMoney, formatMoneyDelta, optionDifference, percentText, pickTier, pickedOption, pickedTier, type ChoiceItem, type ChoiceOffer, type ChoicePicks } from "@signal/core";
import { nameFileTab } from "../analytics";
import { ApiError, api } from "../api";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "long" });
/** A YYYY-MM-DD day as words, without moving it a day in a time zone behind UTC. */
const fmtDay = (day: string) => fmtDate(`${day}T12:00:00Z`);

/**
 * The page where a proposal's client chooses between budget tiers (/c/<token>),
 * without an account: a tier for each device that has options, the total as it
 * changes, and Send. The team approves it before anything is final.
 */
export function ClientChoicePage({ token }: { token: string }) {
  const [data, setData] = useState<ClientChoice | null>(null);
  const [error, setError] = useState("");
  const [picks, setPicks] = useState<ChoicePicks>({});
  const [changing, setChanging] = useState(false);
  const took = (d: ClientChoice) => {
    setData(d);
    setChanging(false);
    // Carry on from what was sent, unless the options have changed since.
    setPicks(d.last?.current ? d.last.picks : {});
  };
  useEffect(() => {
    api.clientChoice(token).then(took, (e) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and reload the page."));
  }, [token]);
  useEffect(() => {
    if (data) nameFileTab(data.name, data.project.name);
  }, [data]);

  const approved = data?.last?.state === "approved";
  const waiting = data?.last?.state === "pending" && data.last.current && !changing;
  const open = !!data && !approved && !data.expired && !waiting;
  return (
    <div className="review-shell">
      <header className="topbar review-top">
        <BrandMark size={28} neutral />
        <strong className="ellipsis">{data?.company || "Options"}</strong>
        <div className="grow" />
        <span className="muted text-caption">Options · no account needed</span>
      </header>
      {!data ? (
        <div className="empty page">{error || "Loading…"}</div>
      ) : (
        <main className={`review-main choice-main${open ? "" : " answered"}`}>
          <section className="review-content choice-content">
            <div className="review-title">
              <div className="grow">
                <span className="muted text-caption">{[data.project.name, data.project.client, data.name].filter(Boolean).join(" · ")}</span>
                <h1 className="text-h3">{open ? "Choose your options" : "Your options"}</h1>
                <span className="muted text-caption">Everything else in the proposal stays the same.</span>
              </div>
            </div>
            <Options offer={data.offer} picks={picks} open={open} onPick={setPicks} />
            {open && (
              <div className="choice-bar" aria-hidden="true">
                <span className="grow">Total</span>
                <strong>{formatMoney(choiceTotals(data.offer, picks).total)}</strong>
              </div>
            )}
            {data.madeWith && (
              <a className="choice-made muted text-caption" href="https://rigg.design" target="_blank" rel="noreferrer">
                Made with Rigg
              </a>
            )}
          </section>
          <aside className="review-side">
            <Summary token={token} data={data} picks={picks} open={open} waiting={waiting} onChange={() => setChanging(true)} onDone={took} />
          </aside>
        </main>
      )}
    </div>
  );
}

function Tiers({ offer, picks, roomId, label, onPick }: { offer: ChoiceOffer; picks: ChoicePicks; roomId?: string; label: string; onPick: (p: ChoicePicks) => void }) {
  const on = pickedTier(offer, picks, roomId);
  return (
    <div className="seg choice-tiers" role="group" aria-label={label}>
      {offer.tiers.map((t) => (
        <button key={t.id} type="button" className={on === t.id ? "on" : ""} aria-pressed={on === t.id} onClick={() => onPick(pickTier(offer, picks, t.id, roomId))}>
          {t.name}
        </button>
      ))}
    </div>
  );
}

function Options({ offer, picks, open, onPick }: { offer: ChoiceOffer; picks: ChoicePicks; open: boolean; onPick: (p: ChoicePicks) => void }) {
  const rooms = offer.rooms.filter((r) => r.items.length);
  const count = rooms.reduce((n, r) => n + r.items.length, 0);
  const sameName = (name: string) => rooms.filter((r) => r.name === name).length > 1;
  const best = offer.tiers.find((t) => t.id === offer.recommended);
  return (
    <div className="choice-list">
      {open && count > 1 && (
        <div className="choice-all">
          <span className="grow">
            Set everything to one level, or choose device by device.{best ? ` We recommend ${best.name}.` : ""}
          </span>
          <Tiers offer={offer} picks={picks} label="Everything" onPick={onPick} />
        </div>
      )}
      {offer.tiers.some((t) => t.description) && (
        <dl className="choice-about">
          {offer.tiers.map((t) => (
            <div key={t.id}>
              <dt>{t.name}</dt>
              <dd>{t.description}</dd>
            </div>
          ))}
        </dl>
      )}
      {rooms.map((r) => (
        <section key={r.id} className="choice-room" aria-label={r.name}>
          <div className="choice-room-head">
            <h2 className="text-h4 grow">
              {r.name}
              {sameName(r.name) ? ` · ${r.flowmap}` : ""}
            </h2>
            {open && rooms.length > 1 && r.items.length > 1 && <Tiers offer={offer} picks={picks} roomId={r.id} label={r.name} onPick={onPick} />}
          </div>
          {r.items.map((i) => (
            <Item key={i.id} offer={offer} item={i} picks={picks} open={open} onPick={(tier) => onPick({ ...picks, [i.id]: tier })} />
          ))}
          {r.fixed.length > 0 && (
            <details className="choice-fixed">
              <summary>
                Also included: {r.fixed.length} more {r.fixed.length === 1 ? "product" : "products"}
              </summary>
              <ul>
                {r.fixed.map((f, n) => (
                  <li key={n}>
                    {f.product}
                    {f.quantity > 1 ? ` × ${f.quantity}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}

function Item({ offer, item, picks, open, onPick }: { offer: ChoiceOffer; item: ChoiceItem; picks: ChoicePicks; open: boolean; onPick: (tier: string) => void }) {
  const group = useId();
  const on = pickedOption(item, picks).tier;
  return (
    <fieldset className="choice-item" disabled={!open}>
      <legend>{item.title}</legend>
      <div className="choice-options">
        {item.options.map((o) => {
          const diff = optionDifference(offer, item, o);
          return (
            <label key={o.tier} className={`choice-option${on === o.tier ? " on" : ""}`}>
              <input type="radio" name={group} checked={on === o.tier} onChange={() => onPick(o.tier)} />
              <span className="choice-option-head">
                <span className="grow">{offer.tiers.find((t) => t.id === o.tier)?.name}</span>
                {offer.recommended === o.tier && <span className="muted text-caption">Recommended</span>}
              </span>
              {o.products.map((p, n) => (
                <span key={n} className="choice-product">
                  {p.product}
                  {p.quantity > 1 ? ` × ${p.quantity}` : ""}
                </span>
              ))}
              <span className="muted text-caption">{diff ? formatMoneyDelta({ amount: diff, currency: offer.currency }) : o.tier === BASE_TIER ? "In the proposal" : "Same price"}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Summary({
  token,
  data,
  picks,
  open,
  waiting,
  onChange,
  onDone,
}: {
  token: string;
  data: ClientChoice;
  picks: ChoicePicks;
  open: boolean;
  waiting: boolean;
  onChange: () => void;
  onDone: (d: ClientChoice) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { offer, last } = data;
  const team = data.company || "the team";
  const totals = choiceTotals(offer, picks);
  const diff = totals.total.amount - choiceTotals(offer, {}).total.amount;
  const changes = choiceChanges(offer, picks);
  // After sending, the answer is at the top of this panel: on a phone that's a long way from the button.
  useEffect(() => {
    if (waiting) panel.current?.scrollIntoView({ block: "nearest" });
  }, [waiting]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Enter your full name.");
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Enter a valid email address, or leave it empty.");
    setBusy(true);
    try {
      onDone(await api.sendClientChoice(token, { revision: data.revision, picks, name: name.trim(), email: email.trim(), note: note.trim() }));
    } catch (err) {
      // Prices updated, answered or expired meanwhile: show the page as it is now.
      if (err instanceof ApiError && (err.status === 409 || err.status === 410)) api.clientChoice(token).then(onDone, () => undefined);
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const head =
    last?.state === "approved" ? (
      <State icon="check" tone="approved" title={`${team} approved this choice`} text={`${last.name} sent it on ${fmtDate(last.at)}. Your proposal is being updated with it.`} />
    ) : data.expired && data.validUntil ? (
      <State icon="clock" tone="closed" title={`This proposal expired on ${fmtDay(data.validUntil)}`} text={`Ask ${team} for an updated one to choose from.`} />
    ) : waiting && last ? (
      <State icon="check" tone="approved" title={`Sent to ${team}`} text={`${last.name} sent this choice on ${fmtDate(last.at)}. Nothing is final yet: ${team} checks it, then updates your proposal.`} />
    ) : last?.state === "sent_back" && last.current ? (
      <div className="choice-reply">
        <State icon="comment" tone="changes" title={`${team} asked for a change`} text="Change your choice below and send it again." />
        <blockquote className="review-quote">{last.reply}</blockquote>
      </div>
    ) : last && !last.current ? (
      <State icon="info" tone="changes" title="The prices have been updated" text={`${team} sent new prices on ${fmtDate(data.sentAt)}. Your earlier choice no longer stands, so please choose again.`} />
    ) : null;

  return (
    <div className="review-panel" ref={panel}>
      {head}
      <div className="choice-totals" aria-live="polite">
        <Row label="Before discount" value={totals.discount && formatMoney(totals.discount.before)} />
        <Row label={`Discount${totals.discount?.percent ? ` (${percentText(totals.discount.percent)})` : ""}`} value={totals.discount && formatMoneyDelta({ ...totals.discount.amount, amount: -totals.discount.amount.amount })} />
        <Row label="Subtotal" value={totals.taxes.length || totals.discount ? formatMoney(totals.subtotal) : undefined} />
        {totals.taxes.map((t) => (
          <Row key={t.name} label={`${t.name} ${percentText(t.percent)}`} value={formatMoney(t.amount)} />
        ))}
        <div className="choice-total">
          <span className="grow">Total</span>
          <strong>{formatMoney(totals.total)}</strong>
        </div>
        <span className="muted text-caption">{diff ? `${formatMoneyDelta({ amount: diff, currency: offer.currency })} against the proposal` : "The same as the proposal"}</span>
      </div>
      {waiting && (
        <div className="review-actions">
          <button type="button" className="btn" onClick={onChange}>
            Change my choice
          </button>
        </div>
      )}
      {open && (
        <form className="choice-form" onSubmit={(e) => void send(e)}>
          <p className="muted text-caption">
            {changes.length ? `${changes.length} ${changes.length === 1 ? "change" : "changes"} from the proposal. ` : ""}
            {team} checks your choice before anything is final{data.validUntil ? `. Prices are valid until ${fmtDay(data.validUntil)}` : ""}.
          </p>
          <div className="field stacked">
            <label htmlFor="cc-name">Full name</label>
            <input id="cc-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </div>
          <div className="field stacked">
            <label htmlFor="cc-email">Email (optional)</label>
            <input id="cc-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} />
          </div>
          <div className="field stacked">
            <label htmlFor="cc-note">Note (optional)</label>
            <textarea id="cc-note" className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
          </div>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <div className="review-actions">
            <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
              {busy ? "Sending…" : "Send my choice"}
            </button>
          </div>
          <p className="muted text-caption">
            Your name, the time and your IP address are recorded with your choice and kept for {team} by RiggStudio (
            <a href="https://rigg.design/privacy#clients" target="_blank" rel="noreferrer">
              privacy
            </a>
            ).
          </p>
        </form>
      )}
    </div>
  );
}

const Row = ({ label, value }: { label: string; value?: string }) =>
  value ? (
    <div className="choice-sum muted text-caption">
      <span className="grow">{label}</span>
      <span>{value}</span>
    </div>
  ) : null;

function State({ icon, tone, title, text }: { icon: "check" | "clock" | "comment" | "info"; tone: "approved" | "closed" | "changes"; title: string; text: string }) {
  return (
    <div className="choice-state" role="status">
      <span className={`tile review-state ${tone}`}>
        <Icon name={icon} />
      </span>
      <h2 className="text-h4">{title}</h2>
      <p className="muted">{text}</p>
    </div>
  );
}
