/**
 * The developer docs at rigg.design/developers: the read-only API and
 * webhooks. Keep in step with apps/api/src/app.ts (the /v1 routes),
 * apps/api/src/webhooks.ts, apps/api/src/mcp.ts (the MCP tools) and
 * packages/db/src/integrations.ts.
 */
import { CLAUDE_LISTING } from "./content";

export const API_BASE = "https://api.rigg.design/v1";
export const MCP_URL = "https://api.rigg.design/mcp";

const MCP_TOOLS: [string, string][] = [
  ["list_projects", "The team's projects, with client, site and owner. Pages like GET /projects."],
  ["get_project", "One project with its rooms and each room's flowmaps."],
  ["get_sketch", "A room and its site sketch: areas, devices, doors and windows."],
  ["get_flowmap", "A flowmap's areas, racks, devices, connections and open comments. detail=full returns the whole design document, as GET /flowmaps/{id} does."],
  ["get_bom", "A flowmap's bill of materials, by area, with totals."],
  ["get_cable_schedule", "Every cable on a flowmap: cable ID, both ends, signal, type and length."],
  ["search_library", "Search the team library of saved and imported products."],
  ["list_device_types", "The built-in device types, with their ports, and the cable types a new flowmap can use."],
  ["create_flowmap", "Adds a new flowmap to a room, or to a new room, from a plan of devices, racks and cables. Needs Sign in with Rigg. check_only=true checks the plan without saving."],
];

const MCP_CONFIG = `{
  "mcpServers": {
    "rigg": {
      "type": "http",
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer rigg_…" }
    }
  }
}`;

const ENDPOINTS: [string, string][] = [
  ["GET /projects", "The team's projects, by id. Pages with limit (1 to 500, default 100) and starting_after=<next>."],
  ["GET /projects/{id}", "One project with its rooms, and each room's flowmaps (names, status, version; no drawings)."],
  ["GET /rooms/{id}", "A room and its sketch: type (room, meeting, classroom, auditorium, venue, stage, studio, outdoor, equipment, other), areas, objects, notes, floor plan settings."],
  ["GET /flowmaps/{id}", "A flowmap and its design: devices, ports, cables, racks, products."],
  ["GET /flowmaps/{id}/bom", "The flowmap's bill of materials as JSON, or CSV with ?format=csv."],
];

const EVENTS: [string, string][] = [
  ["sketch.version_created", "A new version of a room's sketch was kept: a flowmap was made from it, or a flowmap was marked reviewed against it."],
  ["sketch.submitted", "Deprecated name for sketch.version_created, still sent to endpoints that ask for it."],
  ["sketch.changed", "A sketch was saved. Saves within 30 seconds send one event."],
  ["flowmap.submitted", "A flowmap moved to BOM review."],
  ["flowmap.approved", "A flowmap was approved, by the team or by the client through an approval link."],
  ["flowmap.changes_requested", "A client asked for changes through an approval link."],
  ["flowmap.changed", "A flowmap was saved, renamed or moved back from approved. Saves within 30 seconds send one event."],
  ["ping", "Sent only by Send test event on the Team page."],
];

const CURL = `curl ${API_BASE}/projects \\
  -H "Authorization: Bearer rigg_…"`;

const PAYLOAD = `POST https://your-system.example.com/rigg
Content-Type: application/json
Rigg-Event: flowmap.approved
Rigg-Delivery: whd_8f2c…
Rigg-Signature: t=1797670592,v1=5d41402abc4b2a76…

{
  "id": "evt_3b1e…",
  "type": "flowmap.approved",
  "created": "2026-12-19T09:12:03.000Z",
  "team": { "id": "team_…" },
  "data": {
    "project": { "id": "prj_…", "name": "Frankfurt HQ Refit", "client": "Acme" },
    "room": { "id": "rm_…", "name": "Conference Room 4.02", "code": "CR-402", "type": "meeting" },
    "flowmap": { "id": "opt_…", "name": "Option A", "status": "approved", "version": 12 },
    "actor": { "name": "Dana Client", "email": "dana@client.example" },
    "from": "bom_review",
    "to": "approved"
  }
}`;

const VERIFY = `import { createHmac, timingSafeEqual } from "node:crypto";

// rawBody: the request body exactly as received, before JSON parsing.
function verify(rawBody, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300; // within 5 minutes
  return fresh && v1.length === expected.length && timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
}`;

function Table({ rows, head }: { rows: [string, string][]; head: [string, string] }) {
  return (
    <div className="table-scroll">
      <table className="calc-table docs-table">
        <thead>
          <tr>
            <th>{head[0]}</th>
            <th>{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([a, b]) => (
            <tr key={a}>
              <td>
                <code>{a}</code>
              </td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DevelopersContent() {
  return (
    <>
      <p>
        Connect RiggStudio to your ERP, CRM, accounting or project tools, or to an AI assistant. The API and the MCP server read your team&apos;s
        projects, sketches, flowmaps and bills of materials. Webhooks tell your systems the moment a new sketch version is kept or a flowmap is approved.
      </p>

      <h2>API keys</h2>
      <p>
        Team owners and admins make keys in RiggStudio under <strong>Team, API and webhooks</strong>. A key belongs to the team, not to a person, and sees
        every project in the team that isn&apos;t in the Trash. Keys can only read. The API, webhooks and AI agents are on the Pro and Team plans. The key is shown once when you make it; revoke it there any time.
        Making and revoking keys is recorded in the team&apos;s activity log.
      </p>
      <p>Send the key as a bearer token:</p>
      <pre className="docs-code">
        <code>{CURL}</code>
      </pre>

      <h2>Endpoints</h2>
      <p>
        Base URL <code>{API_BASE}</code>. Answers are JSON, times are ISO 8601 in UTC, money is in minor units (cents).
      </p>
      <Table head={["Endpoint", "Returns"]} rows={ENDPOINTS} />
      <p>
        A list answers <code>{"{ data: [...], next }"}</code>; <code>next</code> is null on the last page. A missing key or a revoked one gets 401. Things
        that don&apos;t exist, are in the Trash or belong to another team get 404. Each key can make 300 requests a minute; more get 429.
      </p>

      <h2>MCP server</h2>
      <p>
        Let an AI assistant such as Claude, ChatGPT or Cursor work with your projects through the Model Context Protocol. The MCP server is at{" "}
        <code>{MCP_URL}</code> (Streamable HTTP). Every tool only reads, except <code>create_flowmap</code>, which adds a new flowmap. No tool changes or deletes what&apos;s
        already there.
      </p>
      <p>
        <strong>Sign in with Rigg.</strong> In Claude, connect <a href={CLAUDE_LISTING}>Rigg from the connector directory</a>. In ChatGPT on the web, add the address above and choose OAuth. You log in to Rigg, pick a team and
        allow it. The assistant then reads what you can open in that team, adds flowmaps where you can edit, and stops when you disconnect it under <strong>Connect your agent</strong> in
        RiggStudio or leave the team. Any app on your own computer that supports MCP sign-in works the same way.
      </p>
      <p>
        <strong>API key.</strong> Other clients can send a team API key instead, which reads every project in the team and can&apos;t create anything. The API&apos;s rate limit applies to
        both.
      </p>
      <p>
        For setup steps, questions to try and fixes for common problems, read <a href="/help/connect-chatgpt">Connect ChatGPT to Rigg</a> or{" "}
        <a href="/help/connect-claude">Connect Claude to Rigg</a>.
      </p>
      <Table head={["Tool", "What it does"]} rows={MCP_TOOLS} />
      <p>
        Sign-ins use the OAuth scopes <code>read</code> and <code>write</code>. A connection made with <code>read</code> alone gets a 403 with{" "}
        <code>insufficient_scope</code> from <code>create_flowmap</code>, and the assistant asks you to allow it.
      </p>
      <p>For clients configured with a JSON file and an API key:</p>
      <pre className="docs-code">
        <code>{MCP_CONFIG}</code>
      </pre>

      <h2>Webhooks</h2>
      <p>
        Add an endpoint (an https URL) under <strong>Team, API and webhooks</strong> and pick its events. Rigg sends each event as a JSON POST. Answer
        with any 2xx status within 10 seconds; anything else, a redirect or no answer is a failure.
      </p>
      <Table head={["Event", "When"]} rows={EVENTS} />
      <pre className="docs-code">
        <code>{PAYLOAD}</code>
      </pre>

      <h2>Checking the signature</h2>
      <p>
        Each endpoint has a signing secret (<code>whsec_…</code>), shown once when you add it; make a new one any time. The{" "}
        <code>Rigg-Signature</code> header holds the send time <code>t</code> and <code>v1</code>, the HMAC-SHA256 of <code>t</code>, a dot and the raw
        body, keyed with the secret, in hex. Reject events whose signature doesn&apos;t match or whose time is more than five minutes off.
      </p>
      <pre className="docs-code">
        <code>{VERIFY}</code>
      </pre>

      <h2>Retries and duplicates</h2>
      <p>
        A failed send is tried again after 1 minute, 5 minutes, 30 minutes, 2 hours, 8 hours and 24 hours, then given up. Every try of one event has the
        same <code>id</code>, so store the ids you have handled and skip repeats. Events can arrive out of order: use <code>created</code> and the
        flowmap&apos;s <code>version</code>, or read the latest state from the API. The Team page lists each endpoint&apos;s recent deliveries, with the
        answer it gave, and can send any of them again.
      </p>
      <p>
        Questions, or an endpoint you need? Email <a href="mailto:hey@rigg.design?subject=API">hey@rigg.design</a>.
      </p>
    </>
  );
}
