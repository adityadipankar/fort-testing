import type { ApiKeyInfo, WebhookDelivery, WebhookInfo } from "@signal/client";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { PlanLock } from "../billing/PlanLock";
import { usePlanIncludes } from "../billing/plan";
import { linkProps } from "../router";
import { MCP_URL } from "./agentSetup";
import { timeAgo } from "../editor/Comments";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { confirmDialog } from "../ui/Dialog";

/** The public docs for the API and webhooks, on the marketing site. */
export const DEVELOPER_DOCS_URL = "https://rigg.design/developers";

const EVENT_LABEL: Record<string, string> = {
  "sketch.version_created": "New sketch version",
  "sketch.submitted": "Sketch submitted (old name of New sketch version)",
  "sketch.changed": "Sketch changed",
  "flowmap.submitted": "Flowmap sent for BOM review",
  "flowmap.approved": "Flowmap approved",
  "flowmap.changes_requested": "Client asked for changes",
  "flowmap.changed": "Flowmap changed",
  ping: "Test event",
};

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

/** Shows a new secret once, with a copy button. */
function SecretOnce({ label, value, onDone }: { label: string; value: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="secret-once">
      <div className="text-caption muted">{label}</div>
      <div className="invite-link">
        <input className="input mono" readOnly value={value} onFocus={(e) => e.target.select()} />
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard?.writeText(value).catch(() => {});
            setCopied(true);
          }}
        >
          {copied ? <Icon name="check" /> : <Icon name="copy" />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button className="btn ghost" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function ApiKeys({ canAdd }: { canAdd: boolean }) {
  const [keys, setKeys] = useState<ApiKeyInfo[] | null>(null);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const load = useCallback(() => api.apiKeys().then(setKeys, (e) => toast(message(e))), []);
  useEffect(() => {
    void load();
  }, [load]);
  const live = (keys ?? []).filter((k) => !k.revokedAt);
  return (
    <div className="card-block">
      <h3>API keys</h3>
      <p className="muted text-caption">
        A key lets your own tools read this team&apos;s projects, sketches, flowmaps and BOMs. Keys can only read. Anyone with a key can see every project in
        the team, so keep it secret, like a password.
      </p>
      {canAdd && <form
        className="row wrap"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const made = await api.createApiKey(name.trim());
            setFresh(made.key);
            setName("");
            await load();
          } catch (err) {
            toast(message(err));
          }
        }}
      >
        <input className="input wide" placeholder="What it's for, e.g. ERP sync" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={!name.trim()}>
          <Icon name="plus" /> Create key
        </button>
      </form>}
      {fresh && <SecretOnce label="Copy this key now. You won't see it again." value={fresh} onDone={() => setFresh(null)} />}
      {keys && live.length > 0 && (
        <div className="invite-list">
          {live.map((k) => (
            <div key={k.id} className="member-row">
              <Icon name="lock" size="sm" />
              <div className="grow">
                <div className="ellipsis">{k.name}</div>
                <div className="faint text-caption ellipsis">
                  <span className="mono copyable">{k.prefix}…</span> · made by {k.createdBy || "someone"} {timeAgo(k.createdAt)} ·{" "}
                  {k.lastUsedAt ? `last used ${timeAgo(k.lastUsedAt)}` : "never used"}
                </div>
              </div>
              <button
                className="btn ghost small danger"
                onClick={async () => {
                  if (!(await confirmRevoke(k.name))) return;
                  try {
                    await api.revokeApiKey(k.id);
                    toast(`Revoked "${k.name}".`);
                    await load();
                  } catch (err) {
                    toast(message(err));
                  }
                }}
              >
                Revoke
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const confirmRevoke = (name: string) => confirmDialog({ title: `Revoke "${name}"?`, body: "Anything using it stops working straight away.", action: "Revoke", danger: true });

function stateChip(d: { state: string; status: number | null } | null) {
  if (!d) return <span className="chip">No deliveries yet</span>;
  if (d.state === "succeeded") return <span className="chip ok">Delivered{d.status ? ` · ${d.status}` : ""}</span>;
  if (d.state === "pending") return <span className="chip warn">Retrying{d.status ? ` · ${d.status}` : ""}</span>;
  return <span className="chip error">Failed{d.status ? ` · ${d.status}` : ""}</span>;
}

function Deliveries({ hook }: { hook: WebhookInfo }) {
  const [list, setList] = useState<WebhookDelivery[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => api.webhookDeliveries(hook.id).then(setList, (e) => toast(message(e))), [hook.id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!list) return <div className="faint text-caption">Loading…</div>;
  if (!list.length) return <div className="faint text-caption">Nothing sent yet. Send a test event to check the endpoint.</div>;
  return (
    <ul className="deliveries">
      {list.map((d) => (
        <li key={d.id}>
          <div className="member-row">
            <button className="btn ghost small grow delivery-row" onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}>
              <Icon name={open === d.id ? "chevron" : "right"} size="sm" />
              <span className="grow ellipsis">{EVENT_LABEL[d.event] ?? d.event}</span>
              <span className="faint text-caption">{timeAgo(d.createdAt)}</span>
            </button>
            {stateChip({ state: d.state, status: d.lastStatus })}
            {d.state !== "pending" && (
              <button
                className="btn ghost small"
                title="Send it again now"
                onClick={async () => {
                  try {
                    await api.retryWebhookDelivery(hook.id, d.id);
                    await load();
                  } catch (err) {
                    toast(message(err));
                  }
                }}
              >
                Resend
              </button>
            )}
          </div>
          {open === d.id && (
            <div className="delivery-detail">
              <div className="faint text-caption">
                {d.attempts} attempt{d.attempts === 1 ? "" : "s"}
                {d.lastError ? ` · ${d.lastError}` : ""}
                {d.nextAttemptAt ? ` · next try ${new Date(d.nextAttemptAt).toLocaleString()}` : ""}
              </div>
              <pre className="mono delivery-body">{JSON.stringify(d.payload, null, 2)}</pre>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function EventPicks({ events, value, onChange }: { events: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const all = value.includes("*");
  return (
    <div className="event-picks">
      <label className="check-label">
        <input type="checkbox" checked={all} onChange={(e) => onChange(e.target.checked ? ["*"] : [])} /> All events
      </label>
      {events.filter((ev) => ev !== "sketch.submitted" || value.includes(ev)).map((ev) => (
        <label key={ev} className="check-label">
          <input
            type="checkbox"
            disabled={all}
            checked={all || value.includes(ev)}
            onChange={(e) => onChange(e.target.checked ? [...value, ev] : value.filter((x) => x !== ev))}
          />{" "}
          {EVENT_LABEL[ev] ?? ev}
        </label>
      ))}
    </div>
  );
}

function Webhooks({ canAdd }: { canAdd: boolean }) {
  const [data, setData] = useState<{ webhooks: WebhookInfo[]; events: string[] } | null>(null);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["flowmap.approved", "sketch.version_created"]);
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null);
  const [showing, setShowing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.webhooks().then(setData, (e) => toast(message(e))), []);
  useEffect(() => {
    void load();
  }, [load]);
  const act = async (f: () => Promise<unknown>) => {
    try {
      await f();
      await load();
    } catch (err) {
      toast(message(err));
    }
  };
  return (
    <div className="card-block">
      <h3>Webhooks</h3>
      <p className="muted text-caption">
        Rigg POSTs a signed JSON event to your URL when a new sketch version is kept or a flowmap is approved or changed. Failed sends are retried for about a
        day and a half.
      </p>
      {canAdd && <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await act(async () => {
            const made = await api.createWebhook({ url: url.trim(), events });
            setSecret({ id: made.webhook.id, value: made.secret });
            setUrl("");
          });
          setBusy(false);
        }}
      >
        <div className="row wrap">
          <input className="input wide" type="url" placeholder="https://your-system.example.com/rigg" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn primary" disabled={busy || !url.trim() || !events.length}>
            <Icon name="plus" /> Add webhook
          </button>
        </div>
        {data && <EventPicks events={data.events} value={events} onChange={setEvents} />}
      </form>}
      {data?.webhooks.map((w) => (
        <div key={w.id} className="webhook">
          <div className="member-row">
            <Icon name="send" size="sm" />
            <div className="grow">
              <div className="ellipsis mono copyable">{w.url}</div>
              <div className="faint text-caption ellipsis">{w.events.includes("*") ? "All events" : w.events.map((e) => EVENT_LABEL[e] ?? e).join(", ")}</div>
            </div>
            {w.active ? stateChip(w.lastDelivery) : <span className="chip">Off</span>}
          </div>
          {secret?.id === w.id && (
            <SecretOnce label="Signing secret. Copy it into your receiver now; you won't see it again." value={secret.value} onDone={() => setSecret(null)} />
          )}
          <div className="row wrap webhook-actions">
            <button className="btn small" disabled={!w.active} onClick={() => act(() => api.testWebhook(w.id))}>
              Send test event
            </button>
            <button className="btn ghost small" onClick={() => setShowing(showing === w.id ? null : w.id)}>
              {showing === w.id ? "Hide deliveries" : "Deliveries"}
            </button>
            <button className="btn ghost small" onClick={() => act(() => api.updateWebhook(w.id, { active: !w.active }))}>
              {w.active ? "Switch off" : "Switch on"}
            </button>
            <button
              className="btn ghost small"
              onClick={async () =>
                (await confirmDialog({ title: "Make a new signing secret?", body: "The old one stops working straight away.", action: "Make new secret" })) &&
                act(async () => setSecret({ id: w.id, value: (await api.rotateWebhookSecret(w.id)).secret }))
              }
            >
              New secret
            </button>
            <button
              className="btn ghost small danger"
              onClick={async () => (await confirmDialog({ title: "Delete this webhook?", body: w.url, action: "Delete webhook", danger: true })) && act(() => api.deleteWebhook(w.id))}
            >
              Delete
            </button>
          </div>
          {showing === w.id && <Deliveries key={w.lastDelivery?.at ?? ""} hook={w} />}
        </div>
      ))}
    </div>
  );
}

/** Team page tab: API keys and webhooks. Owners and admins only; new ones need the Pro or Team plan. */
export function TeamIntegrations() {
  const canAdd = usePlanIncludes("apiAccess");
  return (
    <>
      <p className="muted text-caption integrations-intro">
        Connect Rigg to your ERP, CRM or project tools, or let an AI assistant read your projects with a key at the MCP server{" "}
        <span className="copyable mono">{MCP_URL}</span>.{" "}
        <a className="link-btn" {...linkProps("/connect-agent")}>
          Connect your agent
        </a>{" "}
        has the setup for each one.{" "}
        <a className="link-btn" href={DEVELOPER_DOCS_URL} target="_blank" rel="noreferrer">
          Read the API, MCP and webhook docs
        </a>
        .
      </p>
      {!canAdd && <PlanLock feature="apiAccess" keeps="Keys and webhooks you already have keep working." />}
      <ApiKeys canAdd={canAdd} />
      <Webhooks canAdd={canAdd} />
    </>
  );
}
