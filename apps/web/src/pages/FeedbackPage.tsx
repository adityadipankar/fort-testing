import { useState, type FormEvent } from "react";
import { FEEDBACK_MAX, type FeedbackKind } from "@signal/core";
import { api, ApiError } from "../api";
import { useSession } from "../session";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";

const KINDS: { id: FeedbackKind; label: string; ask: string }[] = [
  { id: "positive", label: "Something positive", ask: "What do you like?" },
  { id: "improve", label: "Something to fix or improve", ask: "What happened, or what would you change?" },
];
/** The screen they came from, which the "?" button passes on. Only ever a path. */
const cameFrom = () => {
  const from = new URLSearchParams(window.location.search).get("from") ?? "";
  return /^\/[\w\-./]*$/.test(from) && from.length <= 300 ? from : undefined;
};

/** Send feedback, from the "?" button on every screen, in a tab of its own (Aditya, 2026-12-26). */
export function FeedbackPage() {
  const session = useSession();
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState("");
  const [replyTo, setReplyTo] = useState(session?.user.email ?? "");
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState<string | null>(null);
  const ready = !!kind && !!message.trim() && state === "writing";
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setState("sending");
    setError(null);
    try {
      await api.sendFeedback({ kind, message: message.trim(), replyTo: replyTo.trim() || undefined, from: cameFrom() });
      setState("sent");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");
      setState("writing");
    }
  };
  const again = () => {
    setKind(null);
    setMessage("");
    setState("writing");
  };
  return (
    <div className="feedback">
      <header className="legal-head">
        <a href="/" className="legal-brand" aria-label="RiggStudio home">
          <BrandMark size={28} />
          <span>RiggStudio</span>
        </a>
      </header>
      <main className="feedback-body">
        {state === "sent" ? (
          <div className="feedback-sent" role="status">
            <div>
              <h1>Thank you</h1>
              <p>{replyTo.trim() ? `We read everything you send. If we have a question, we'll write to ${replyTo.trim()}.` : "We read everything you send."}</p>
            </div>
            <button type="button" className="btn" onClick={again}>
              Send another
            </button>
          </div>
        ) : (
          <>
            <h1>Send feedback</h1>
            <p>Tell us what you like, or what we should fix or improve.</p>
            <form className="feedback-form" onSubmit={(e) => void send(e)}>
              <fieldset className="feedback-field">
                <legend>What are you sending?</legend>
                <div className="feedback-kinds">
                  {KINDS.map((k) => (
                    <label key={k.id} className="feedback-kind">
                      <input type="radio" name="kind" checked={kind === k.id} onChange={() => setKind(k.id)} />
                      {k.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="feedback-field">
                <label htmlFor="feedback-message">Message</label>
                <textarea id="feedback-message" className="textarea" rows={7} maxLength={FEEDBACK_MAX} value={message} placeholder={KINDS.find((k) => k.id === kind)?.ask ?? "Pick one above, then write here."} onChange={(e) => setMessage(e.target.value)} />
              </div>
              <div className="feedback-field">
                <label htmlFor="feedback-reply">
                  Reply email <span className="faint w-regular">(optional)</span>
                </label>
                <input id="feedback-reply" className="input" type="email" autoComplete="email" value={replyTo} placeholder="you@example.com" onChange={(e) => setReplyTo(e.target.value)} />
              </div>
              {error && (
                <div className="auth-error" role="alert">
                  <Icon name="alert" />
                  <span>{error}</span>
                </div>
              )}
              <div className="feedback-foot">
                <button type="submit" className="btn primary" disabled={!ready}>
                  {state === "sending" ? "Sending…" : "Send"}
                </button>
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
