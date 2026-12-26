import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { SharedPackage, SharedPackageView } from "@signal/client";
import { sheetsDocument } from "@signal/report";
import { cursor } from "@signal/tokens";
import { nameFileTab } from "../analytics";
import { ApiError, api } from "../api";
import { COMMENTS_CSS, SheetCommentsPanel, useLinkedComment, useSheetComments } from "../drawings/SheetComments";
import { ReadToolbar } from "../drawings/SheetToolbar";
import { usePackageComments } from "../drawings/usePackageComments";
import { CommenterId, MentionPeople } from "../editor/Comments";
import { navigate, useLocation } from "../router";
import { useSession } from "../session";
import { BrandMark } from "../ui/Brand";
import { DialogHost } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { PageList, Preview, PX_PER_MM, groupPages, thumbWidth, type PreviewHandle, type Selection } from "../ui/PageView";
import { usePanelWidths } from "../ui/PanelResize";
import { printHtml } from "../ui/printFrame";
import { toast, ToastHost } from "../ui/Toast";
import { AuthLayout, AuthPage } from "./AuthPage";

/** The pictures on the sheets have links that work for about an hour. */
const LINKS_MS = 45 * 60_000;
const SHEETS_CSS = `html,body,.page{cursor:${cursor.select};}${COMMENTS_CSS}`;
const failure = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the server. Check your connection and try again.");
const keyAt = (id: string) => `rigg.shareKey.${id}`;

/**
 * A drawing package as a client sees it (/d/<package id>; Aditya, 2026-12-26):
 * the sheets as they are now, to read, download and comment on. They come in
 * with the link or the code from their email and stay signed in here. The team
 * is sent on to the package itself.
 */
export function SharedPackagePage({ id }: { id: string }) {
  const { query } = useLocation();
  const session = useSession();
  const [data, setData] = useState<SharedPackage | null>(null);
  const [error, setError] = useState("");
  // The key is taken out of the address, so that it is in no copied link and no page view. A reload still has it.
  const [key, setKey] = useState(() => query.get("key") ?? sessionStorage.getItem(keyAt(id)));
  const [withAccount] = useState(() => query.has("login"));
  useEffect(() => {
    const u = new URL(location.href);
    if (!u.searchParams.has("key") && !u.searchParams.has("login")) return;
    const k = u.searchParams.get("key");
    if (k) sessionStorage.setItem(keyAt(id), k);
    u.searchParams.delete("key");
    u.searchParams.delete("login");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }, [id]);
  const forget = useCallback(() => {
    sessionStorage.removeItem(keyAt(id));
    setKey(null);
  }, [id]);
  const load = useCallback(async () => {
    try {
      setData(await api.sharedPackage(id, navigator.language));
      setError("");
    } catch (e) {
      setError(failure(e));
    }
  }, [id]);
  const who = session?.user.id;
  useEffect(() => {
    if (session !== undefined) void load();
  }, [load, session === undefined, who]);
  const comment = query.get("comment");
  const team = data?.access === "team";
  useEffect(() => {
    if (team) navigate(`/drawings/${encodeURIComponent(id)}${comment ? `?comment=${encodeURIComponent(comment)}` : ""}`, { replace: true });
  }, [team, id, comment]);

  const body = (() => {
    if (!data && error)
      return (
        <Step title="The drawings couldn't be opened" sub={error}>
          <div className="auth-actions">
            <button type="button" className="auth-submit" onClick={() => void load()}>
              Try again
            </button>
          </div>
        </Step>
      );
    if (!data || data.access === "team") return <div className="empty">Loading…</div>;
    if (data.access === "none") {
      if (key) return <Continue id={id} token={key} onDone={() => (forget(), void load())} onGone={forget} />;
      if (withAccount && session === null) return <AuthPage />;
      return <AskLink id={id} account={session?.user.email} onDone={load} />;
    }
    if (!data.me.name) return <YourName id={id} onDone={load} />;
    return <Viewer key={data.me.id} id={id} data={data} comment={comment} reload={load} />;
  })();
  return (
    <>
      {body}
      <DialogHost />
      <ToastHost />
    </>
  );
}

// ── Coming in ────────────────────────────────────────────────────────────

const Step = ({ title, sub, children }: { title: string; sub: ReactNode; children?: ReactNode }) => (
  <AuthLayout>
    <h1 className="auth-title">{title}</h1>
    <p className="auth-sub">{sub}</p>
    {children}
  </AuthLayout>
);
const ErrorNote = ({ text }: { text: string }) => (
  <div className="auth-error" role="alert">
    <Icon name="alert" />
    <span>{text}</span>
  </div>
);
function Submit({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button className="auth-submit" disabled={busy || disabled}>
      {busy && <span className="auth-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}
/** One thing being sent, and what went wrong. */
function useSend() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (f: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send, setError };
}

/** From the email's link. A mail scanner opens links too, so it is used only when they press Continue. */
function Continue({ id, token, onDone, onGone }: { id: string; token: string; onDone: () => void; onGone: () => void }) {
  const [email, setEmail] = useState("");
  const [failed, setFailed] = useState("");
  const { busy, error, send } = useSend();
  useEffect(() => {
    api.sharedPackageKey(id, token).then(
      (r) => setEmail(r.email),
      (e) => (e instanceof ApiError && e.status === 410 ? (toast(e.message), onGone()) : setFailed(failure(e))),
    );
  }, [id, token, onGone]);
  if (!email && !failed) return <div className="empty">Loading…</div>;
  return (
    <Step title="Open the drawings" sub={email ? <>You're opening them as {email}.</> : failed}>
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(async () => {
            await api.sharedPackageSignIn(id, { key: token });
            onDone();
          });
        }}
      >
        {error && <ErrorNote text={error} />}
        <Submit busy={busy}>Continue</Submit>
      </form>
      <p className="auth-switch">
        <button type="button" className="auth-link" onClick={onGone}>
          Use a different email
        </button>
      </p>
    </Step>
  );
}

/** Without a link that works: ask for one, or type the code from it. */
function AskLink({ id, account, onDone }: { id: string; account?: string; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const { busy, error, send, setError } = useSend();
  const ask = () => send(async () => (await api.sharedPackageLink(id, email.trim()), setSent(true)));
  if (sent)
    return (
      <Step title="Check your email" sub={<>If these drawings are shared with {email.trim()}, we've sent a link and a six-digit code. Open the link, or type the code here.</>}>
        <form
          className="auth-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send(async () => {
              await api.sharedPackageSignIn(id, { email: email.trim(), code });
              await onDone();
            });
          }}
        >
          <label className="auth-field">
            <span className="auth-label">Code</span>
            <input className="input mono" inputMode="numeric" autoComplete="one-time-code" autoFocus required maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" />
          </label>
          {error && <ErrorNote text={error} />}
          <Submit busy={busy} disabled={code.length !== 6}>
            Open the drawings
          </Submit>
        </form>
        <p className="auth-switch">
          <button type="button" className="auth-link" disabled={busy} onClick={() => void ask()}>
            Send it again
          </button>{" "}
          or{" "}
          <button type="button" className="auth-link" onClick={() => (setSent(false), setCode(""), setError(""))}>
            use a different email
          </button>
        </p>
      </Step>
    );
  return (
    <Step title="Open the drawings" sub={account ? <>These drawings aren't shared with {account}, the account you're logged in to. Enter the email they were shared with.</> : <>Enter the email these drawings were shared with. We'll send you a link and a code. You don't need a password.</>}>
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <label className="auth-field">
          <span className="auth-label">Email</span>
          <input className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" />
        </label>
        {error && <ErrorNote text={error} />}
        <Submit busy={busy} disabled={!email.trim()}>
          Email me a link
        </Submit>
      </form>
    </Step>
  );
}

/** Once, the first time: every comment has a name. */
function YourName({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const { busy, error, send } = useSend();
  return (
    <Step title="What's your name?" sub="It shows beside your comments.">
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(async () => {
            await api.sharedPackageName(id, name.trim());
            await onDone();
          });
        }}
      >
        <label className="auth-field">
          <span className="auth-label">Name</span>
          <input className="input" autoComplete="name" autoFocus required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your full name" />
        </label>
        {error && <ErrorNote text={error} />}
        <Submit busy={busy} disabled={!name.trim()}>
          Continue
        </Submit>
      </form>
    </Step>
  );
}

// ── The drawings ─────────────────────────────────────────────────────────

function Viewer({ id, data, comment, reload }: { id: string; data: SharedPackageView; comment: string | null; reload: () => Promise<void> }) {
  const { me, pages, people } = data;
  useEffect(() => nameFileTab(data.name, data.project), [data.name, data.project]);
  const width = usePanelWidths().width("pages");
  const [sel, setSel] = useState<Selection>(null);
  const [commenting, setCommenting] = useState(false);
  // Beside the sheets where there is room; on a phone, once asked for.
  const [listed, setListed] = useState(() => !matchMedia("(max-width: 960px)").matches);
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const backend = useMemo(() => api.sharedPackageComments(id), [id]);
  // The sheets changed since they were drawn: draw them again as they are now.
  const drawn = useRef(data.stamp);
  drawn.current = data.stamp;
  const asked = useRef("");
  const store = usePackageComments(backend, me, data, ({ stamp }) => {
    if (stamp === drawn.current || stamp === asked.current) return;
    asked.current = stamp;
    void reload();
  });
  useEffect(() => {
    const t = setInterval(() => void reload(), LINKS_MS);
    return () => clearInterval(t);
  }, [reload]);
  const pxW = data.widthMm * PX_PER_MM;
  const pins = useSheetComments({ store, sheets: pages, pxW, shown: true, commenting });
  useLinkedComment(comment, true, store, pins.showThread, (t) => (setListed(true), setUnfolded(t)));

  const onKey = useRef((_: KeyboardEvent) => {});
  onKey.current = (e) => {
    if (pins.popup || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog'], [role='menu']")) return;
    const key = e.key.toLowerCase();
    if (key === "c") setCommenting((on) => !on);
    else if (commenting && (key === "escape" || key === "v")) setCommenting(false);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const heard = useRef<Document | null>(null);
  const onPins = pins.onDraw;
  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      onPins(el);
      if (!el.contentDocument || heard.current === el.contentDocument) return;
      heard.current = el.contentDocument;
      heard.current.addEventListener("keydown", (e) => onKey.current(e));
    },
    [onPins],
  );
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await printHtml(sheetsDocument(data.head, pages.map((p) => p.html), data.name));
    } catch {
      toast("Couldn't build the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    await api.sharedPackageSignOut().catch(() => undefined);
    await reload();
  };
  const open = store.threads?.filter((t) => !t.root.resolved).length ?? 0;
  return (
    <CommenterId.Provider value={me.id}>
      <MentionPeople.Provider value={people}>
        <div className="shared-shell">
          <header className="topbar">
            <BrandMark size={28} neutral />
            <div className="shared-title grow">
              <strong className="ellipsis">{data.name}</strong>
              <span className="faint text-caption ellipsis">{[data.project, data.company].filter(Boolean).join(" · ")}</span>
            </div>
            <button type="button" className={`btn${listed ? " on" : ""}`} aria-pressed={listed} title={listed ? "Hide comments" : "Show comments"} onClick={() => setListed(!listed)}>
              <Icon name="comment" size="sm" /> <span className="shared-word">Comments</span> {open > 0 && <span className="muted">{open}</span>}
            </button>
            <button type="button" className="btn" disabled={busy} title="Save the sheets as a PDF (opens the print dialog: choose Save as PDF)" onClick={() => void download()}>
              <Icon name="pdf" size="sm" /> <span className="shared-word">Download PDF</span>
            </button>
            {me.guest && (
              <button type="button" className="btn shared-out" title={`Signed in as ${me.name} (${me.email})`} onClick={() => void signOut()}>
                Sign out
              </button>
            )}
          </header>
          <div className={`shared-work${listed ? " listed" : ""}`}>
            <aside className="panel left pp-pages" aria-label="Sheets">
              <div className="panel-head">
                <span className="grow">Sheets</span>
                <span className="faint w-regular">{pages.filter((p) => !p.waiting).length}</span>
              </div>
              <PageList
                groups={groupPages(pages)}
                head={data.head}
                pxW={pxW}
                pxH={data.heightMm * PX_PER_MM}
                thumbW={thumbWidth(width)}
                sel={sel}
                canEdit={false}
                onPick={(s, page) => {
                  setSel(s);
                  if (page !== undefined) preview.current?.scrollTo(page);
                }}
                onMove={() => {}}
                onMenu={() => {}}
              />
            </aside>
            <main className="stage pp-stage">
              <Preview ref={preview} head={data.head} pages={pages} pxW={pxW} fills sel={sel} headRoom={false} css={SHEETS_CSS} onDraw={onDraw} onPick={(block, kind) => setSel(block ? { kind: "block", id: block } : kind === "cover" ? { kind: "cover" } : null)} />
              <ReadToolbar commenting={commenting} onComment={setCommenting} />
            </main>
            {listed && (
              <aside className="panel right" aria-label="Comments">
                <SheetCommentsPanel store={store} sheets={pages} comments={pins} unfolded={unfolded} onUnfold={setUnfolded} onClose={() => setListed(false)} />
              </aside>
            )}
          </div>
        </div>
        {pins.popup}
      </MentionPeople.Provider>
    </CommenterId.Provider>
  );
}
