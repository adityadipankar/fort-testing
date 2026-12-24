import { randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  AreaKind,
  FlowmapPlan,
  PortDirection,
  ProductCategory,
  SignalType,
  cableTypeList,
  capRight,
  DEFAULT_CABLE_ID_PATTERN,
  cableEndText,
  cableSchedule,
  designLookup,
  deviceTypeList,
  emptyDesign,
  flowmapFromPlan,
  freezeCosts,
  generateBom,
  placementText,
  productLookup,
  type Bom,
  type FileKind,
  type Product,
  type RoomDesign,
} from "@signal/core";
import {
  ForbiddenError,
  NotFoundError,
  accessibleProjects,
  agentOfToken,
  apiGetFlowmap,
  apiGetProject,
  apiGetRoom,
  apiListProjects,
  createOption,
  createRoom,
  getTeamSettings,
  listLibrary,
  listProducts,
  projectAccess,
  projectOfOption,
  projectOfRoom,
  projectPricing,
  teamOfApiKey,
  type AgentSession,
  type AuditAction,
  type Db,
} from "@signal/db";
import { signInChallenge, writeChallenge } from "./oauth";
import { reportError } from "./sentry";

/**
 * Rigg's MCP server: the public API (/v1) as Model Context Protocol
 * tools, so an AI assistant (Claude, ChatGPT, Cursor…) can read a team's
 * projects, sketches, flowmaps, BOMs, cable schedules and team catalog. Two ways in:
 * a team's API key, which sees the whole team, or a person's "Sign in with
 * Rigg" (oauth.ts), which sees what they can open in RiggStudio. Streamable HTTP, stateless: every request is one JSON-RPC
 * message (or a batch) POSTed to /mcp, answered as JSON. The tools
 * only read, except create_flowmap, which adds a new flowmap as the person who
 * signed in (never with an API key) and changes nothing that exists. Documented at rigg.design/developers.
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
const SERVER_INFO = { name: "rigg", title: "Rigg", version: "1.1.0" };
const INSTRUCTIONS =
  "One Rigg team's AV projects. Start with list_projects, then get_project for its rooms and flowmaps. " +
  "A room has a site sketch (get_sketch); a flowmap is the signal flow design (get_flowmap), with a bill of materials (get_bom) and a cable schedule (get_cable_schedule). " +
  "search_library looks through the team catalog: the products the team saved or imported. " +
  "create_flowmap adds a new flowmap to a room from a plan of devices, racks and cables; list_device_types gives the device and cable types it takes. It never changes an existing flowmap. Every other tool only reads. Prices are in minor units (cents).";

/** Who is asking: a team's API key (no viewer), or a person through Sign in with Rigg. */
type Reader = { teamId: string; viewer: null } | AgentSession;

export interface McpDeps {
  /** The per-key (or per-connection) rate limit shared with /v1. */
  allow: (keyId: string) => boolean;
  /** Where RiggStudio is, for links to what was made. */
  appUrl: (c: Context) => string;
  auditItem: (who: { id: string; name: string; email: string }, kind: "sketch" | "flowmap", id: string, action: AuditAction, details?: Record<string, unknown>) => Promise<void>;
  /** Whether the team's plan keeps costs on products (Pro and Team). */
  keepsCosts: (teamId: string) => Promise<boolean>;
}

/** Something in the arguments the assistant can put right and send again. */
class ArgumentProblem extends Error {}

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;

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
  /** The main fields of the answer (structuredContent). More may come with them. */
  outputSchema: Record<string, unknown>;
  /** Adds something to the team's work, so it needs a person's sign-in with the write scope. */
  writes?: boolean;
  run: (who: Reader, args: Record<string, unknown>, c: Context) => Promise<unknown>;
}

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
/** What an answer always has, for the assistant to plan with. Loose on purpose: apps refuse an answer that breaks its schema. */
const answer = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: true });
const listOf = (description: string) => ({ type: "array", description, items: { type: "object" } });
const text = (description: string) => ({ type: "string", description });
const maybe = (type: string, description: string) => ({ type: [type, "null"], description });
const idArg = (key: string, what: string) => z.object({ [key]: z.string().min(1).max(100) }).transform((a) => a[key] as string).describe(what);

const CREATE_FLOWMAP_SCHEMA = obj(
  {
    room_id: str("The room to add the flowmap to, from get_project. Leave out to make a new room."),
    project_id: str("With new_room_name: the project the new room goes in."),
    new_room_name: str("With project_id: makes a room with this name, and an empty sketch, for the flowmap."),
    name: str("The flowmap's name, e.g. 'Option A'."),
    areas: {
      type: "array",
      description: "Areas to add beyond those on the room's sketch: walls, the ceiling, tables, floor zones. Devices refer to them by name.",
      items: obj({ name: str("e.g. 'North wall'."), kind: { type: "string", enum: AreaKind.options } }, ["name", "kind"]),
    },
    racks: {
      type: "array",
      description: "Equipment racks, for devices that go in one. Left out: no rack, other than those on the sketch.",
      items: obj({ name: str("e.g. 'Main rack'."), size_u: { type: "integer", minimum: 1, maximum: 60, description: "Height in rack units. Left out: sized to what goes in it." }, location: str("Where it stands, e.g. 'AV closet'.") }, ["name"]),
    },
    devices: {
      type: "array",
      description: "Every device, up to 300. Devices already on the room's sketch stay on the flowmap; give sketch_ref to say more about one.",
      items: obj(
        {
          key: str("Your own short name for the device, unique in this plan. Cables refer to it."),
          type: str("A device type from list_device_types, e.g. 'display_65', or the id of an item from search_library. Optional with sketch_ref."),
          sketch_ref: str("The ref of the device on the room's sketch that this is, e.g. 'FP-01'."),
          name: str("What the drawing calls it. Left out: the type's name."),
          brand: str("The brand, once chosen."),
          model: str("The model, once chosen."),
          area: str("The area it is in, by name. Give an area or a rack; leave both out for a device loose in the room."),
          rack: str("The rack it is in, by name."),
          rack_unit: { type: "integer", minimum: 1, maximum: 60, description: "The lowest rack unit it takes, 1 being the bottom. Left out: the next free space from the top." },
          quantity: { type: "integer", minimum: 1, description: "How many the bill of materials counts for this one symbol (default 1)." },
          notes: str("Notes for the installer."),
          ports: {
            type: "array",
            description: "The device's own ports, in place of the type's usual ones. Only for a model whose ports differ.",
            items: obj({ name: str("e.g. 'HDMI IN 1'."), signal: { type: "string", enum: SignalType.options }, direction: { type: "string", enum: PortDirection.options } }, ["name", "signal", "direction"]),
          },
        },
        ["key"],
      ),
    },
    cables: {
      type: "array",
      description: "Every cable, up to 1,000, one per pair of ports. A port takes one cable.",
      items: obj(
        {
          from_device: str("A device's key, or the ref of a device on the sketch."),
          from_port: str("The port's name. 'HDMI IN' takes the first free one of HDMI IN 1, 2, 3…"),
          to_device: str("A device's key, or the ref of a device on the sketch."),
          to_port: str("The port's name."),
          cable_type: str("A cable type from list_device_types, e.g. 'hdmi_aoc', or the id of a cable from search_library. Left out: the usual cable for the signal."),
          length_m: { type: "number", exclusiveMinimum: 0, description: "Length in meters, when known. Cable sold by the meter needs it for the bill of materials." },
          note: str("A note on the cable."),
        },
        ["from_device", "from_port", "to_device", "to_port"],
      ),
    },
    add_power: { type: "boolean", description: "Feeds devices that need mains power and have no power cable here, from outlets in their area and PDUs in their rack (default true)." },
    check_only: { type: "boolean", description: "Checks the plan and reports what it would make, without saving anything (default false)." },
  },
  ["name", "devices"],
);
const CreateFlowmapInput = FlowmapPlan.extend({
  room_id: z.string().min(1).max(100).optional(),
  project_id: z.string().min(1).max(100).optional(),
  new_room_name: z.string().trim().min(1).max(200).optional(),
  name: z.string().trim().min(1).max(200),
  check_only: z.boolean().default(false),
}).strict();

function tools(db: Db, deps: McpDeps): Tool[] {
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
  /** As mayRead, and they must be able to edit that kind of file there. */
  const mayAdd = async (who: AgentSession, projectId: string | null, what: string, kind: FileKind) => {
    await mayRead(who, projectId, what, kind);
    const access = (await projectAccess(db, who.viewer, projectId!))!;
    if ((access.rights ? capRight(access.role, access.rights[kind]) : access.role) !== "edit")
      throw new ForbiddenError(`${who.viewer.name || "This person"} can view this project but can't edit its ${kind === "sketch" ? "rooms" : "flowmaps"}. Someone who can edit has to give them edit access in Rigg.`);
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
      outputSchema: answer({ data: listOf("The projects: id, name, client, site, description, the owner's name, and when each was made and last changed."), next: maybe("string", "Pass as starting_after for the next page. Null on the last page.") }),
      run: async (who, args) => {
        const a = z.object({ limit: z.number().int().min(1).max(500).default(100), starting_after: z.string().max(100).optional() }).parse(args);
        const only = who.viewer ? [...(await accessibleProjects(db, who.viewer)).keys()] : undefined;
        const page = await apiListProjects(db, who.teamId, { limit: a.limit, after: a.starting_after, only });
        // The owner's name is enough to tell whose project it is; their email and account id stay in Rigg.
        return { ...page, data: page.data.map((p) => ({ ...p, owner: p.owner && { name: p.owner.name } })) };
      },
    },
    {
      name: "get_project",
      title: "Get a project",
      description: "Gets one project with its rooms, and each room's flowmaps: ids, names, status and versions. Use it to find the room_id and flowmap_id that the other tools take. Returns no drawings.",
      inputSchema: obj({ project_id: str("The project's id.") }, ["project_id"]),
      outputSchema: answer({ id: text("The project's id."), name: text("The project's name."), rooms: listOf("The rooms: id, name, code, status, and flowmaps with their ids, names, status and versions.") }),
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
      outputSchema: answer({ id: text("The room's id."), name: text("The room's name."), sketch: { type: "object", description: "The site sketch: outline, openings, areas and devices." } }),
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
      // The rest depends on detail, so it isn't listed as always there.
      outputSchema: answer({ id: text("The flowmap's id."), name: text("The flowmap's name."), status: text("Where the design stands, e.g. draft or approved."), version: { type: "integer", description: "The flowmap's version." } }),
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
      outputSchema: answer({
        flowmapId: text("The flowmap's id."),
        lines: listOf("One line per product: quantity, unit price and total. Amounts are in minor units (cents)."),
        subtotal: maybe("object", "The lines' total before tax. Null when the lines mix currencies."),
        taxes: listOf("Each tax: name, percent and amount."),
        grandTotal: maybe("object", "The total with taxes. Null when the lines mix currencies."),
      }),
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
      outputSchema: answer({ flowmapId: text("The flowmap's id."), cables: listOf("The cables: ID, both ends, signal, cable type and length in meters.") }),
      run: async (who, args) => {
        const [f, catalog, settings] = await Promise.all([flowmap(who, args, "flowmap"), listProducts(db), getTeamSettings(db, who.teamId)]);
        const lookup = designLookup(f.design, productLookup(catalog));
        return { flowmapId: f.id, version: f.version, idsLocked: !!f.design.idLock, cables: cableSchedule(f.design, lookup, settings.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN, settings.deviceTypes) };
      },
    },
    {
      name: "search_library",
      title: "Search the team catalog",
      description: "Searches the team catalog: the devices, racks and cables the team saved or imported from supplier price lists. Use it to find a product the team already uses, or its price. Matches words in brand, model, name and SKU. Leave the query out to list them all.",
      inputSchema: obj({ query: str("Words to look for, e.g. 'shure ceiling mic'."), limit: { type: "integer", minimum: 1, maximum: 200, description: "Most items to return (default 50)." } }),
      outputSchema: answer({ total: { type: "integer", description: "How many items match." }, items: listOf("The items: id, brand, model, name, SKU and price.") }),
      run: async (who, args) => {
        const a = z.object({ query: z.string().max(200).default(""), limit: z.number().int().min(1).max(200).default(50) }).parse(args);
        const words = a.query.toLowerCase().split(/\s+/).filter(Boolean);
        const text = (p: Product) => `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase();
        const all = (await listLibrary(db, who.teamId)).filter((p) => words.every((w) => text(p).includes(w)));
        return { total: all.length, items: all.slice(0, a.limit) };
      },
    },
    {
      name: "list_device_types",
      title: "List device and cable types",
      description:
        "Lists the built-in, brand-neutral device types a new flowmap can use (displays, cameras, DSPs, switches, outlets…) and the cable types. With a query or a category, each type comes with its usual ports. " +
        "Use it before create_flowmap, to get the type and port names it takes. For products the team already uses, see search_library.",
      inputSchema: obj({ query: str("Words to look for, e.g. 'display' or 'poe switch'. Leave query and category out for the names of all of them, without ports."), category: { type: "string", enum: ProductCategory.options.filter((c) => c !== "cable" && c !== "rack"), description: "Only this kind of device." } }),
      outputSchema: answer({ devices: listOf("The device types."), cables: listOf("The cable types.") }),
      run: async (_who, args) => {
        const a = z.object({ query: z.string().max(200).default(""), category: ProductCategory.optional() }).parse(args);
        return { devices: deviceTypeList(a.query, a.category), cables: cableTypeList() };
      },
    },
    {
      name: "create_flowmap",
      title: "Create a flowmap",
      description:
        "Creates a new flowmap, the signal flow design of a room, from a plan of its devices, racks and cables. Use it when the person asks for a flowmap or a system design to be made in Rigg. " +
        "Plan what the person asked for and only what that needs to work, such as power and network, and tell them what you added. " +
        "It starts from the room's sketch (see get_sketch), so surveyed devices are kept. Each call adds one new flowmap and never changes or replaces an existing one. " +
        "If the plan has a mistake, nothing is saved and the answer lists what to fix. Returns the flowmap's id and link, each device's reference, and what Rigg's design checks still find.",
      inputSchema: CREATE_FLOWMAP_SCHEMA,
      outputSchema: answer({
        saved: { type: "boolean", description: "False when check_only was set." },
        devices: listOf("Each device with its key in the plan, its reference and its place."),
        cables: { type: "integer", description: "How many cables the flowmap has." },
        checks: { type: "object", description: "What Rigg's design checks still find: how many, and the first of them." },
      }),
      writes: true,
      run: async (who, args, c) => {
        if (!who.viewer) throw new ForbiddenError("A team API key can only read. To create flowmaps, connect with Sign in with Rigg instead.");
        const { room_id, project_id, new_room_name, name, check_only, ...plan } = CreateFlowmapInput.parse(args);
        if (room_id ? project_id || new_room_name : !project_id || !new_room_name) throw new ArgumentProblem("Give room_id, or project_id together with new_room_name for a new room.");
        const projectId = room_id ? await projectOfRoom(db, room_id) : project_id!;
        await mayAdd(who, projectId, room_id ? "Room" : "Project", "flowmap");
        if (!room_id) await mayAdd(who, projectId, "Project", "sketch");
        // Also refuses another team's project, and anything in the Trash.
        const survey = room_id ? (await apiGetRoom(db, who.teamId, room_id)).sketch : emptyDesign();
        const project = await apiGetProject(db, who.teamId, projectId!);

        const [library, catalog, costs] = await Promise.all([listLibrary(db, who.teamId), listProducts(db), deps.keepsCosts(who.teamId)]);
        const made = flowmapFromPlan(plan, { survey, library, newId, catalog: productLookup(catalog) });
        if (!made.ok) {
          const shown = made.problems.slice(0, 40);
          throw new ArgumentProblem(`Nothing was saved. Fix ${made.problems.length === 1 ? "this" : `these ${made.problems.length} problems`} and send the whole plan again:\n${shown.map((p) => `- ${p}`).join("\n")}${made.problems.length > shown.length ? `\n- and ${made.problems.length - shown.length} more` : ""}`);
        }
        const { refs, addedForPower, checks } = made.flowmap;
        const design = costs ? made.flowmap.design : freezeCosts(emptyDesign(), made.flowmap.design);
        const report = {
          areas: design.areas.length,
          racks: design.racks.map((r) => ({ ref: r.ref, name: r.name, sizeU: r.sizeU })),
          devices: refs.map((r) => ({ ...r, location: placementText(design, design.objects.find((o) => o.ref === r.ref)!) })),
          cables: design.connections.length,
          addedForPower,
          checks: { total: checks.length, first: checks.slice(0, 40).map((i) => i.message) },
        };
        if (check_only) return { saved: false, ...report };

        const person = who.viewer;
        const room = room_id ? project.rooms.find((r) => r.id === room_id)! : await createRoom(db, { id: newId("rm"), projectId: project.id, name: new_room_name! });
        if (!room_id) await deps.auditItem(person, "sketch", room.id, "sketch.created", { agent: who.appName });
        const { versionCreated, ...row } = await createOption(db, { id: newId("opt"), roomId: room.id, name, design }, person.name);
        if (versionCreated) await deps.auditItem(person, "sketch", room.id, "sketch.version_created", { version: row.basedOnRev });
        await deps.auditItem(person, "flowmap", row.id, "flowmap.created", { sketch: room.sketchName || "Sketch", version: row.basedOnRev, agent: who.appName });
        return { saved: true, flowmapId: row.id, name: row.name, url: `${deps.appUrl(c)}/options/${encodeURIComponent(row.id)}`, projectId: project.id, project: project.name, roomId: room.id, room: room.name, ...report };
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
const security = (t: Tool) => [{ type: "oauth2", scopes: t.writes ? ["read", "write"] : ["read"] }];
/** Creating only adds, so it isn't "destructive", but calling it twice makes two flowmaps. */
const annotations = (t: Tool) => ({ title: t.title, readOnlyHint: !t.writes, destructiveHint: false, idempotentHint: !t.writes, openWorldHint: false });

/** The /mcp app. */
export function mcpApp(db: Db, deps: McpDeps) {
  const { allow } = deps;
  const list = tools(db, deps);
  const byName = new Map(list.map((t) => [t.name, t]));
  const app = new Hono();

  const handle = async (who: Reader, m: RpcMessage, c: Context): Promise<object | null> => {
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
          // A team key only reads, so it isn't offered what it can't use.
          tools: list
            .filter((t) => who.viewer || !t.writes)
            .map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, securitySchemes: security(t), _meta: { securitySchemes: security(t) }, annotations: annotations(t) })),
        });
      case "tools/call": {
        const tool = typeof params.name === "string" ? byName.get(params.name) : undefined;
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`);
        const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, unknown>;
        // ChatGPT asks for more access from this answer; for other apps the request itself is refused (see below).
        if (tool.writes && who.viewer && !who.canWrite)
          return rpcResult(id, {
            content: [{ type: "text", text: "This connection to Rigg can only read. Connect Rigg again and allow it to add flowmaps." }],
            _meta: { "mcp/www_authenticate": [writeChallenge(c)] },
            isError: true,
          });
        try {
          const out = await tool.run(who, args, c);
          return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
        } catch (e) {
          // Problems the assistant can act on come back as tool errors, not protocol errors.
          const text = e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ArgumentProblem ? e.message : e instanceof z.ZodError ? `Check the arguments: ${e.issues.slice(0, 40).map((i) => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}` : null;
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
    // Connected before Rigg could add flowmaps: a 403 makes Claude ask the person to allow it, then try again.
    const asksToWrite = (m: RpcMessage) => m.method === "tools/call" && byName.get(String((m.params as { name?: unknown } | undefined)?.name))?.writes;
    if (who.viewer && !who.canWrite && who.appName !== "ChatGPT" && messages.some(asksToWrite)) {
      c.header("WWW-Authenticate", writeChallenge(c));
      return c.json({ error: "insufficient_scope", error_description: "This connection to Rigg can only read. Connect Rigg again and allow it to add flowmaps." }, 403);
    }
    const answers = (await Promise.all(messages.map((m) => handle(who, m, c)))).filter((a): a is object => a !== null);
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
