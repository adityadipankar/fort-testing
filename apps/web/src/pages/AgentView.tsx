import { useState, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { linkProps } from "../router";
import { useSession } from "../session";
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

/**
 * Dashboard > Connect your agent: make a key, paste the setup into an AI
 * agent, and it can read the team's projects through the MCP server. Keys are
 * the team's API keys, so only owners and admins see this page.
 */
export function AgentView() {
  const admin = useSession()?.role !== "member";
  const [agentId, setAgentId] = useState<AgentId>("claude-code");
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const agent = AGENTS.find((a) => a.id === agentId)!;

  if (!admin)
    return (
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="plugs" />
        </span>
        <strong>Ask an owner or admin</strong>
        <p className="muted">Connecting an agent takes a team API key, which only your team&apos;s owners and admins can make.</p>
      </div>
    );

  const create = async () => {
    setBusy(true);
    try {
      setKey((await api.createApiKey(agent.label)).key);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agent-page">
      <p className="muted agent-intro">
        Ask your AI agent about your projects, sketches, flowmaps, BOMs, cable schedules and library. It can read them but never change them.
      </p>
      <Step title="1. Pick your agent">
        <div className="seg" role="group" aria-label="Agent">
          {AGENTS.map((a) => (
            <button key={a.id} type="button" className={a.id === agentId ? "on" : ""} aria-pressed={a.id === agentId} onClick={() => setAgentId(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
        {agent.note && <p className="muted text-caption agent-note">{agent.note}</p>}
      </Step>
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
      <Step title={`3. Add Rigg to ${agent.label}`}>
        <p className="muted text-caption">{agent.how}</p>
        {agent.setup(key ?? KEY_PLACEHOLDER).map((text) => (
          <CopyBlock key={text} text={text} disabled={!key && text !== MCP_URL} />
        ))}
      </Step>
      <Step title="4. Ask it something">
        <p className="muted text-caption">Try &ldquo;List my Rigg projects&rdquo; or &ldquo;Which cables in this flowmap are longer than 50 feet?&rdquo;</p>
        <a className="link-btn text-caption" href={DEVELOPER_DOCS_URL} target="_blank" rel="noreferrer">
          See everything an agent can read
        </a>
      </Step>
    </div>
  );
}
