import { Hono } from "hono";
import { z } from "zod";
import { capRight, DEFAULT_CABLE_ID_PATTERN, cableSchedule, designLookup, generateBom, productLookup, type FileKind, type Product } from "@signal/core";
import {
  NotFoundError,
  accessibleProjects,
  agentOfToken,
  apiGetFlowmap,
  apiGetProject,
  apiGetRoom,
  apiListProjects,
  getTeamSettings,
  listLibrary,
  listProducts,
  projectAccess,
  projectOfOption,
  projectOfRoom,
  teamOfApiKey,
  type Db,
  type Viewer,
} from "@signal/db";
import { signInChallenge } from "./oauth";

/**
 * Rigg's MCP server: the read-only public API (/v1) as Model Context Protocol
 * tools, so an AI assistant (Claude, ChatGPT, Cursor…) can read a team's
 * projects, sketches, flowmaps, BOMs, cable schedules and library. Two ways in:
 * a team's API key, which sees the whole team, or a person's "Sign in with
 * Rigg" (oauth.ts), which sees what they can open in RiggStudio. Streamable HTTP, stateless: every request is one JSON-RPC
 * message (or a batch) POSTed to /mcp, answered as JSON. No tool writes
 * anything. Documented at rigg.design/developers.
 */

/** Protocol versions this server speaks, newest first. */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const SERVER_INFO = { name: "rigg", title: "Rigg", version: "1.0.0" };
const INSTRUCTIONS =
  "Read-only access to one Rigg team's AV projects. Start with list_projects, then get_project for its rooms and flowmaps. " +
  "A room has a site sketch (get_sketch); a flowmap is the signal flow design (get_flowmap), with a bill of materials (get_bom) and a cable schedule (get_cable_schedule). " +
  "search_library looks through the team's own saved products. Prices are in minor units (cents).";

/** Who is reading: a team's API key (no viewer), or a person through Sign in with Rigg. */
interface Reader {
  teamId: string;
  viewer: Viewer | null;
}

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (who: Reader, args: Record<string, unknown>) => Promise<unknown>;
}

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const idArg = (key: string, what: string) => z.object({ [key]: z.string().min(1).max(100) }).transform((a) => a[key] as string).describe(what);

function tools(db: Db): Tool[] {
  /**
   * For a person: only projects they can open, and only the kinds of file
   * their seat lets them see, as in RiggStudio. What they can't open looks
   * missing.
   */
  const mayRead = async (who: Reader, projectId: string | null, what: string, kind?: FileKind) => {
    if (!who.viewer) return;
    const access = projectId ? await projectAccess(db, who.viewer, projectId) : null;
    const hidden = kind && access?.rights && capRight(access.role, access.rights[kind]) === "none";
    if (!access || hidden) throw new NotFoundError(`${what} not found`);
  };
  const flowmap = async (who: Reader, args: Record<string, unknown>, kind?: FileKind) => {
    const id = idArg("flowmap_id", "flowmap").parse(args);
    await mayRead(who, await projectOfOption(db, id), "Flowmap", kind);
    return apiGetFlowmap(db, who.teamId, id);
  };
  return [
    {
      name: "list_projects",
      title: "List projects",
      description: "The team's projects (not those in the Trash), oldest first, with client, site and owner. Page with starting_after = the previous page's next.",
      inputSchema: obj({ limit: { type: "integer", minimum: 1, maximum: 500, description: "Projects per page, 1 to 500 (default 100)." }, starting_after: str("A project id: list the projects after it.") }),
      run: async (who, args) => {
        const a = z.object({ limit: z.number().int().min(1).max(500).default(100), starting_after: z.string().max(100).optional() }).parse(args);
        const only = who.viewer ? [...(await accessibleProjects(db, who.viewer)).keys()] : undefined;
        return apiListProjects(db, who.teamId, { limit: a.limit, after: a.starting_after, only });
      },
    },
    {
      name: "get_project",
      title: "Get a project",
      description: "One project with its rooms, and each room's flowmaps (ids, names, status, versions). No drawings: use get_sketch and get_flowmap for those.",
      inputSchema: obj({ project_id: str("The project's id.") }, ["project_id"]),
      run: async (who, args) => {
        const id = idArg("project_id", "project").parse(args);
        await mayRead(who, id, "Project");
        return apiGetProject(db, who.teamId, id);
      },
    },
    {
      name: "get_sketch",
      title: "Get a room's site sketch",
      description: "A room and its site sketch as surveyed: outline, doors and windows, areas (walls, ceiling, floor zones) and the devices placed in them.",
      inputSchema: obj({ room_id: str("The room's id, from get_project.") }, ["room_id"]),
      run: async (who, args) => {
        const id = idArg("room_id", "room").parse(args);
        await mayRead(who, await projectOfRoom(db, id), "Room", "sketch");
        return apiGetRoom(db, who.teamId, id);
      },
    },
    {
      name: "get_flowmap",
      title: "Get a flowmap",
      description: "A flowmap (signal flow design): areas, devices with their ports and products, racks, cable connections, comments.",
      inputSchema: obj({ flowmap_id: str("The flowmap's id, from get_project.") }, ["flowmap_id"]),
      run: (who, args) => flowmap(who, args, "flowmap"),
    },
    {
      name: "get_bom",
      title: "Get a flowmap's bill of materials",
      description: "The bill of materials counted from a flowmap: one line per product with quantity, unit price and total, by area, with taxes and totals.",
      inputSchema: obj({ flowmap_id: str("The flowmap's id.") }, ["flowmap_id"]),
      run: async (who, args) => {
        const [f, catalog] = await Promise.all([flowmap(who, args, "bom"), listProducts(db)]);
        return { flowmapId: f.id, version: f.version, status: f.status, ...generateBom(f.design, productLookup(catalog)) };
      },
    },
    {
      name: "get_cable_schedule",
      title: "Get a flowmap's cable schedule",
      description: "Every cable on a flowmap: its cable ID, both ends (device, port, location), signal, cable type and length.",
      inputSchema: obj({ flowmap_id: str("The flowmap's id.") }, ["flowmap_id"]),
      run: async (who, args) => {
        const [f, catalog, settings] = await Promise.all([flowmap(who, args, "flowmap"), listProducts(db), getTeamSettings(db, who.teamId)]);
        const lookup = designLookup(f.design, productLookup(catalog));
        return { flowmapId: f.id, version: f.version, idsLocked: !!f.design.idLock, cables: cableSchedule(f.design, lookup, settings.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN) };
      },
    },
    {
      name: "search_library",
      title: "Search the team library",
      description: "Devices, racks and cables the team saved or imported from supplier price lists, matched on brand, model, name and SKU. Leave the query out to list them all.",
      inputSchema: obj({ query: str("Words to look for, e.g. 'shure ceiling mic'."), limit: { type: "integer", minimum: 1, maximum: 200, description: "Most items to return (default 50)." } }),
      run: async (who, args) => {
        const a = z.object({ query: z.string().max(200).default(""), limit: z.number().int().min(1).max(200).default(50) }).parse(args);
        const words = a.query.toLowerCase().split(/\s+/).filter(Boolean);
        const text = (p: Product) => `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase();
        const all = (await listLibrary(db, who.teamId)).filter((p) => words.every((w) => text(p).includes(w)));
        return { total: all.length, items: all.slice(0, a.limit) };
      },
    },
  ];
}

type RpcId = string | number | null;
interface RpcMessage {
  jsonrpc?: unknown;
  id?: RpcId;
  method?: unknown;
  params?: unknown;
}

const rpcError = (id: RpcId, code: number, message: string) => ({ jsonrpc: "2.0" as const, id, error: { code, message } });
const rpcResult = (id: RpcId, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });

/** How ChatGPT learns that a tool needs the sign-in (its docs ask for this on every tool). */
const SECURITY = [{ type: "oauth2", scopes: ["read"] }];

/** The /mcp app. `allow(keyId)` is the per-key (or per-connection) rate limit shared with /v1. */
export function mcpApp(db: Db, allow: (keyId: string) => boolean) {
  const list = tools(db);
  const byName = new Map(list.map((t) => [t.name, t]));
  const app = new Hono();

  const handle = async (who: Reader, m: RpcMessage): Promise<object | null> => {
    const isRequest = m.id !== undefined && m.id !== null;
    if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return isRequest ? rpcError(m.id ?? null, -32600, "Invalid request") : null;
    // Notifications (no id) get no answer.
    if (!isRequest) return null;
    const id = m.id!;
    const params = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, unknown>;
    switch (m.method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
        const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0];
        return rpcResult(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
      }
      case "ping":
        return rpcResult(id, {});
      case "tools/list":
        return rpcResult(id, {
          tools: list.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, securitySchemes: SECURITY, _meta: { securitySchemes: SECURITY }, annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } })),
        });
      case "tools/call": {
        const tool = typeof params.name === "string" ? byName.get(params.name) : undefined;
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`);
        const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, unknown>;
        try {
          const out = await tool.run(who, args);
          return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
        } catch (e) {
          // Problems the assistant can act on come back as tool errors, not protocol errors.
          const text = e instanceof NotFoundError ? e.message : e instanceof z.ZodError ? `Check the arguments: ${e.issues.map((i) => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}` : null;
          if (text === null) throw e;
          return rpcResult(id, { content: [{ type: "text", text }], isError: true });
        }
      }
      default:
        return rpcError(id, -32601, `Method not found: ${m.method}`);
    }
  };

  app.post("/", async (c) => {
    const h = c.req.header("Authorization") ?? "";
    const key = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    const byKey = key ? await teamOfApiKey(db, key) : null;
    const agent = key && !byKey ? await agentOfToken(db, key) : null;
    const who: Reader | null = byKey ? { teamId: byKey.teamId, viewer: null } : agent;
    if (!who) {
      c.header("WWW-Authenticate", signInChallenge(c, !!key));
      return c.json({ error: "Sign in with Rigg, or send a team API key: Authorization: Bearer rigg_… (make one on the Team page, API and webhooks)." }, 401);
    }
    if (!allow(byKey ? `api:${byKey.keyId}` : `agent:${agent!.grantId}`)) return c.json(rpcError(null, -32000, "Too many requests. The limit is 300 a minute."), 429);
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(rpcError(null, -32700, "Parse error"), 400);
    }
    const batch = Array.isArray(body);
    const messages = (batch ? body : [body]) as RpcMessage[];
    if (!messages.length || messages.length > 50 || messages.some((m) => !m || typeof m !== "object")) return c.json(rpcError(null, -32600, "Invalid request"), 400);
    const answers = (await Promise.all(messages.map((m) => handle(who, m)))).filter((a): a is object => a !== null);
    // Only notifications or responses: accepted, nothing to say.
    if (!answers.length) return c.body(null, 202);
    return c.json(batch ? answers : answers[0]);
  });
  // No server-to-client stream and no sessions: GET and DELETE aren't offered.
  app.on(["GET", "DELETE"], "/", (c) => {
    c.header("Allow", "POST");
    return c.json({ error: "This MCP server answers POST requests only (Streamable HTTP, stateless)." }, 405);
  });
  return app;
}
