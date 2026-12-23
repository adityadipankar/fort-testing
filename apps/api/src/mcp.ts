import { Hono } from "hono";
import { z } from "zod";
import { capRight, DEFAULT_CABLE_ID_PATTERN, cableEndText, cableSchedule, designLookup, generateBom, placementText, productLookup, type Bom, type FileKind, type Product, type RoomDesign } from "@signal/core";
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
  projectPricing,
  teamOfApiKey,
  type Db,
  type Viewer,
} from "@signal/db";
import { signInChallenge } from "./oauth";
import { reportError } from "./sentry";

/**
 * Rigg's MCP server: the read-only public API (/v1) as Model Context Protocol
 * tools, so an AI assistant (Claude, ChatGPT, Cursor…) can read a team's
 * projects, sketches, flowmaps, BOMs, cable schedules and library. Two ways in:
 * a team's API key, which sees the whole team, or a person's "Sign in with
 * Rigg" (oauth.ts), which sees what they can open in RiggStudio. Streamable HTTP, stateless: every request is one JSON-RPC
 * message (or a batch) POSTed to /mcp, answered as JSON. No tool writes
 * anything. Documented at rigg.design/developers.
 */

/**
 * A flowmap's BOM as the public API and the assistant tools give it: in the
 * project's currency, with its taxes and labour, like the BOM in RiggStudio.
 * With no cost entered on any line there is no cost or margin to report
 * (the arithmetic alone would call it 100%).
 */
export async function flowmapBom(db: Db, flowmapId: string, design: RoomDesign): Promise<Bom> {
  const [catalog, projectId] = await Promise.all([listProducts(db), projectOfOption(db, flowmapId)]);
  if (!projectId) throw new NotFoundError("Flowmap not found");
  const bom = generateBom(design, productLookup(catalog), await projectPricing(db, projectId));
  return bom.lines.some((l) => l.totalCost) ? bom : { ...bom, cost: null, margin: null, marginPercent: null };
}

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

/**
 * A flowmap in the words people use: names and references instead of ids,
 * without drawing coordinates or full product records. A large flowmap's whole
 * document runs past 100 KB, most of it no use to an assistant.
 */
function flowmapSummary(f: Omit<Awaited<ReturnType<typeof apiGetFlowmap>>, "design"> & { design: RoomDesign }, catalog: Product[], pattern: string) {
  const { design: d, ...head } = f;
  const lookup = designLookup(d, productLookup(catalog));
  const product = (id?: string) => {
    const p = id ? lookup(id) : undefined;
    return p ? [p.brand, p.model].filter(Boolean).join(" ") || p.name : null;
  };
  return {
    ...head,
    areas: d.areas.map((a) => ({ name: a.name, kind: a.kind, ...(a.notes ? { notes: a.notes } : {}) })),
    racks: d.racks.map((r) => ({ ref: r.ref, name: r.name, sizeU: r.sizeU, location: r.location, product: product(r.productId) })),
    devices: d.objects.map((o) => ({ ref: o.ref, name: o.name, location: placementText(d, o), product: product(o.productId), quantity: o.bomQuantity, ...(o.notes ? { notes: o.notes } : {}) })),
    connections: cableSchedule(d, lookup, pattern).map((c) => ({ cable: c.id, from: cableEndText(c.from), to: cableEndText(c.to), signal: c.signal })),
    openComments: d.comments.filter((c) => !c.parentId && !c.resolved).map((c) => ({ author: c.author, text: c.text, createdAt: c.createdAt, replies: d.comments.filter((x) => x.parentId === c.id).map((x) => ({ author: x.author, text: x.text })) })),
  };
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
      description: "Lists the projects in the Rigg team that this connection can read. Use it first, to find a project by its name, client or site. Returns projects (not those in the Trash), oldest first, with client, site and owner. Page with starting_after = the previous page's next.",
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
      description: "Gets one project with its rooms, and each room's flowmaps: ids, names, status and versions. Use it to find the room_id and flowmap_id that the other tools take. Returns no drawings.",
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
      description: "Gets a room and its site sketch as surveyed. Use it for questions about the room itself, or what was found on site. Returns the outline, doors and windows, areas (walls, ceiling, floor zones) and the devices placed in them.",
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
      description:
        "Gets a flowmap, the signal flow design of a room. Use it for questions about which devices are in the design and how they connect. " +
        "Returns areas, racks, devices with their products, connections and open comments. For cable types and lengths use get_cable_schedule; for quantities and prices, get_bom.",
      inputSchema: obj(
        {
          flowmap_id: str("The flowmap's id, from get_project."),
          detail: {
            type: "string",
            enum: ["summary", "full"],
            description: "summary (default) gives names and references. full gives the whole design document, with ports, drawing coordinates and product records; it can be over 100 KB for a large room.",
          },
        },
        ["flowmap_id"],
      ),
      run: async (who, args) => {
        const { detail } = z.object({ detail: z.enum(["summary", "full"]).default("summary") }).parse(args);
        const f = await flowmap(who, args, "flowmap");
        if (detail === "full") return f;
        const [catalog, settings] = await Promise.all([listProducts(db), getTeamSettings(db, who.teamId)]);
        return flowmapSummary(f, catalog, settings.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN);
      },
    },
    {
      name: "get_bom",
      title: "Get a flowmap's bill of materials",
      description: "Gets the bill of materials counted from a flowmap. Use it for questions about quantities, prices and totals. Returns one line per product with quantity, unit price and total, by area, with taxes and totals.",
      inputSchema: obj({ flowmap_id: str("The flowmap's id, from get_project.") }, ["flowmap_id"]),
      run: async (who, args) => {
        const f = await flowmap(who, args, "bom");
        return { flowmapId: f.id, version: f.version, status: f.status, ...(await flowmapBom(db, f.id, f.design)) };
      },
    },
    {
      name: "get_cable_schedule",
      title: "Get a flowmap's cable schedule",
      description: "Gets every cable on a flowmap. Use it for questions about cable runs, types and lengths, or what plugs into what. Returns each cable's ID, both ends (device, port, location), signal, cable type and length.",
      inputSchema: obj({ flowmap_id: str("The flowmap's id, from get_project.") }, ["flowmap_id"]),
      run: async (who, args) => {
        const [f, catalog, settings] = await Promise.all([flowmap(who, args, "flowmap"), listProducts(db), getTeamSettings(db, who.teamId)]);
        const lookup = designLookup(f.design, productLookup(catalog));
        return { flowmapId: f.id, version: f.version, idsLocked: !!f.design.idLock, cables: cableSchedule(f.design, lookup, settings.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN) };
      },
    },
    {
      name: "search_library",
      title: "Search the team library",
      description: "Searches the devices, racks and cables the team saved or imported from supplier price lists. Use it to find a product the team already uses, or its price. Matches words in brand, model, name and SKU. Leave the query out to list them all.",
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
          if (text === null) {
            console.error(e);
            reportError(e, { route: `/mcp ${tool.name}`, method: "POST" });
            return rpcResult(id, { content: [{ type: "text", text: `Rigg couldn't finish ${tool.name} because of a problem on its side. Try again in a minute. If it keeps failing, email hey@rigg.design.` }], isError: true });
          }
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
