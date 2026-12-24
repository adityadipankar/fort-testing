import type { ConnectedAgent } from "@signal/client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { PlanLock } from "../billing/PlanLock";
import { usePlanIncludes } from "../billing/plan";
import { timeAgo } from "../editor/Comments";
import { linkProps } from "../router";
import { useSession } from "../session";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { AGENTS, KEY_PLACEHOLDER, MCP_URL, type AgentId } from "./agentSetup";
import { DEVELOPER_DOCS_URL } from "./TeamIntegrations";

/** Text to paste elsewhere, with a button that copies all of it. */
function CopyBlock({ text, disabled }: { text: string; disabled?: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const done = copied === text;
  return (
    <div className="agent-copy">
      <pre className="mono delivery-body">{text}</pre>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => setCopied(text),
            () => toast("Couldn't copy it. Select the text and copy it instead."),
          )
        }
      >
        <Icon name={done ? "check" : "copy"} /> {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card-block">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

const problem = (e: unknown) => toast(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");

/** The agents this person signed in to Rigg from, in any of their teams. Nothing shows until there is one. */
function Connected() {
  const [agents, setAgents] = useState<ConnectedAgent[]>([]);
  const load = useCallback(() => api.connectedAgents().then(setAgents, () => undefined), []);
  useEffect(() => {
    void load();
    // Connecting happens in another tab: look again when they come back.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);
  if (!agents.length) return null;
  const disconnect = async (a: ConnectedAgent) => {
    if (!(await confirmDialog({ title: `Disconnect ${a.name}?`, body: `It stops reading ${a.team.name} right away. You can connect it again any time.`, action: "Disconnect", danger: true }))) return;
    try {
      await api.disconnectAgent(a.id);
      toast(`Disconnected ${a.name}.`);
    } catch (e) {
      problem(e);
    }
    await load();
  };
  return (
    <section className="card-block">
      <h3>Signed in with your account</h3>
      <div className="invite-list">
        {agents.map((a) => (
          <div key={a.id} className="member-row">
            <Icon name="plugs" size="sm" />
            <div className="grow">
              <div className="ellipsis">{a.name}</div>
              <div className="faint text-caption ellipsis">
                Reads {a.team.name} · {a.lastUsedAt ? `last used ${timeAgo(a.lastUsedAt)}` : "not used yet"}
              </div>
            </div>
            <button type="button" className="btn ghost small danger" onClick={() => void disconnect(a)}>
              Disconnect
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Dashboard > Connect your agent. ChatGPT and Claude sign in with Rigg,
 * read what the person can open and add flowmaps where they can edit; anyone can connect them. The others take a
 * team API key, so only owners and admins see those.
 */
export function AgentView() {
  const admin = useSession()?.role !== "member";
  const agents = AGENTS.filter((a) => a.signIn || admin);
  const [agentId, setAgentId] = useState<AgentId>("chatgpt");
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const agent = agents.find((a) => a.id === agentId) ?? agents[0]!;
  const canConnect = usePlanIncludes("apiAccess");

  const create = async () => {
    setBusy(true);
    try {
      setKey((await api.createApiKey(agent.label)).key);
    } catch (e) {
      problem(e);
    } finally {
      setBusy(false);
    }
  };

  const intro = (
    <>
      <p className="muted agent-intro">
        Ask your AI agent about your projects, sketches, flowmaps, BOMs, cable schedules and catalog. ChatGPT and Claude can also make you a new flowmap. No agent can change or delete what&apos;s already there.
      </p>
      <Connected />
    </>
  );
  if (!canConnect)
    return (
      <div className="agent-page">
        {intro}
        <PlanLock feature="apiAccess" keeps="Agents you already connected keep working." />
      </div>
    );
  return (
    <div className="agent-page">
      {intro}
      <Step title="1. Pick your agent">
        <div className="seg" role="group" aria-label="Agent">
          {agents.map((a) => (
            <button key={a.id} type="button" className={a.id === agent.id ? "on" : ""} aria-pressed={a.id === agent.id} onClick={() => setAgentId(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
        {agent.note && <p className="muted text-caption agent-note">{agent.note}</p>}
      </Step>
      {!agent.signIn && (
        <Step title="2. Make a key">
          <p className="muted text-caption">
            Anyone with the key can read every project in the team, so keep it secret, like a password. Revoke it any time under{" "}
            <a className="link-btn" {...linkProps("/team/integrations")}>
              API and webhooks
            </a>
            .
          </p>
          {key ? (
            <p className="agent-made" role="status">
              <Icon name="check" /> Key made and added below. Copy it before you leave: you won&apos;t see it again.
            </p>
          ) : (
            <button type="button" className="btn primary" disabled={busy} onClick={() => void create()}>
              <Icon name="plus" /> Create key
            </button>
          )}
        </Step>
      )}
      <Step title={`${agent.signIn ? 2 : 3}. Add Rigg to ${agent.label}`}>
        <p className="muted text-caption">{agent.how}</p>
        {agent.listing && (
          <p>
            <a className="btn primary" href={agent.listing.url} target="_blank" rel="noreferrer">
              {agent.listing.label}
            </a>
          </p>
        )}
        {agent.setup(key ?? KEY_PLACEHOLDER).map((text) => (
          <CopyBlock key={text} text={text} disabled={!key && text !== MCP_URL} />
        ))}
      </Step>
      {agent.signIn && (
        <Step title="3. Sign in with Rigg">
          <p className="muted text-caption">
            {agent.label} sends you to Rigg. Log in, pick the team it can work in, and press Allow. It sees only what you can open yourself, and adds flowmaps only where you can edit.
          </p>
        </Step>
      )}
      <Step title="4. Ask it something">
        <p className="muted text-caption">Try &ldquo;List my Rigg projects&rdquo; or &ldquo;Which cables in this flowmap are longer than 50 feet?&rdquo;{agent.signIn && <> To get a first design, try &ldquo;Make a flowmap for the boardroom: two displays, a video bar and a touch panel.&rdquo;</>}</p>
        <a className="link-btn text-caption" href={DEVELOPER_DOCS_URL} target="_blank" rel="noreferrer">
          See everything an agent can do
        </a>
      </Step>
    </div>
  );
}
