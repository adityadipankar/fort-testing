import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { apiKeys, projects, roomOptions, rooms, users, webhookDeliveries, webhooks, type WebhookDeliveryState } from "./schema";

/**
 * Team integrations: API keys for the read-only public API, and webhooks
 * that tell a team's other systems when something happens in Rigg.
 */

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------- API keys

export const API_KEY_PREFIX = "rigg_";

export interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const keyInfo = (r: typeof apiKeys.$inferSelect): ApiKeyInfo => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  createdBy: r.createdByName,
  createdAt: r.createdAt.toISOString(),
  lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  revokedAt: r.revokedAt?.toISOString() ?? null,
});

/** Make a key. The returned `key` is the only time the whole key is seen. */
export async function createApiKey(
  db: Db,
  teamId: string,
  name: string,
  by: { id: string; name: string },
): Promise<{ key: string; apiKey: ApiKeyInfo }> {
  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const [row] = await db
    .insert(apiKeys)
    .values({ id: id("key"), teamId, name, prefix: key.slice(0, API_KEY_PREFIX.length + 6), hash: sha256(key), createdBy: by.id, createdByName: by.name })
    .returning();
  return { key, apiKey: keyInfo(row!) };
}

/** A team's keys, newest first, revoked ones included (marked). */
export async function listApiKeys(db: Db, teamId: string): Promise<ApiKeyInfo[]> {
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.teamId, teamId)).orderBy(desc(apiKeys.createdAt));
  return rows.map(keyInfo);
}

/** Stop a key working. Null when the team has no such key that still works. */
export async function revokeApiKey(db: Db, teamId: string, keyId: string): Promise<ApiKeyInfo | null> {
  const [row] = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.teamId, teamId), isNull(apiKeys.revokedAt)))
    .returning();
  return row ? keyInfo(row) : null;
}

/** The team a key works for, or null. Notes when it was last used (at most once a minute). */
export async function teamOfApiKey(db: Db, key: string): Promise<{ teamId: string; keyId: string } | null> {
  if (!key.startsWith(API_KEY_PREFIX) || key.length > 200) return null;
  const [row] = await db
    .select({ id: apiKeys.id, teamId: apiKeys.teamId, lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(and(eq(apiKeys.hash, sha256(key)), isNull(apiKeys.revokedAt)));
  if (!row) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000)
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  return { teamId: row.teamId, keyId: row.id };
}

// ---------------------------------------------------------------- webhooks

/** Every event a webhook can ask for. "ping" is only sent by "Send test event". */
export const WEBHOOK_EVENTS = [
  "sketch.version_created",
  /** Deprecated: sent alongside sketch.version_created for endpoints that still ask for it. */
  "sketch.submitted",
  "sketch.changed",
  "flowmap.submitted",
  "flowmap.approved",
  "flowmap.changes_requested",
  "flowmap.changed",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number] | "ping";

/** How long after each failed attempt the next one is made; then it is given up. */
export const WEBHOOK_RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 8 * 3600_000, 24 * 3600_000];
export const WEBHOOK_MAX_ATTEMPTS = WEBHOOK_RETRY_DELAYS_MS.length + 1;
/** A "changed" event waits this long, so a burst of saves goes out as one event with the latest state. */
export const WEBHOOK_CHANGED_DELAY_MS = 30_000;

export interface WebhookInfo {
  id: string;
  url: string;
  description: string;
  events: string[];
  active: boolean;
  createdAt: string;
  /** How the latest delivery went, for the list. */
  lastDelivery: { state: WebhookDeliveryState; status: number | null; at: string } | null;
}

const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

export async function listWebhooks(db: Db, teamId: string): Promise<WebhookInfo[]> {
  const rows = await db.select().from(webhooks).where(eq(webhooks.teamId, teamId)).orderBy(asc(webhooks.createdAt));
  const out: WebhookInfo[] = [];
  for (const w of rows) {
    const [last] = await db
      .select({ state: webhookDeliveries.state, status: webhookDeliveries.lastStatus, at: webhookDeliveries.updatedAt })
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.webhookId, w.id), gt(webhookDeliveries.attempts, 0)))
      .orderBy(desc(webhookDeliveries.updatedAt))
      .limit(1);
    out.push({
      id: w.id,
      url: w.url,
      description: w.description,
      events: w.events,
      active: w.active,
      createdAt: w.createdAt.toISOString(),
      lastDelivery: last ? { state: last.state, status: last.status, at: last.at.toISOString() } : null,
    });
  }
  return out;
}

async function webhookOf(db: Db, teamId: string, webhookId: string) {
  const [w] = await db.select().from(webhooks).where(and(eq(webhooks.id, webhookId), eq(webhooks.teamId, teamId)));
  if (!w) throw new NotFoundError("Webhook not found");
  return w;
}

/** Add an endpoint. The secret is returned here and by rotating it, nowhere else. */
export async function createWebhook(
  db: Db,
  teamId: string,
  input: { url: string; description?: string; events: string[] },
  by: string,
): Promise<{ webhook: WebhookInfo; secret: string }> {
  const secret = newSecret();
  const [w] = await db
    .insert(webhooks)
    .values({ id: id("wh"), teamId, url: input.url, description: input.description ?? "", events: input.events, secret, createdBy: by })
    .returning();
  return { webhook: { id: w!.id, url: w!.url, description: w!.description, events: w!.events, active: w!.active, createdAt: w!.createdAt.toISOString(), lastDelivery: null }, secret };
}

export async function updateWebhook(
  db: Db,
  teamId: string,
  webhookId: string,
  input: { url?: string; description?: string; events?: string[]; active?: boolean },
): Promise<{ before: typeof webhooks.$inferSelect; after: WebhookInfo }> {
  const before = await webhookOf(db, teamId, webhookId);
  await db.update(webhooks).set({ ...input, updatedAt: new Date() }).where(eq(webhooks.id, webhookId));
  // Switching an endpoint off drops what was still waiting to go to it.
  if (input.active === false)
    await db
      .update(webhookDeliveries)
      .set({ state: "failed", lastError: "Webhook switched off", updatedAt: new Date() })
      .where(and(eq(webhookDeliveries.webhookId, webhookId), eq(webhookDeliveries.state, "pending")));
  const after = (await listWebhooks(db, teamId)).find((w) => w.id === webhookId)!;
  return { before, after };
}

export async function rotateWebhookSecret(db: Db, teamId: string, webhookId: string): Promise<string> {
  await webhookOf(db, teamId, webhookId);
  const secret = newSecret();
  await db.update(webhooks).set({ secret, updatedAt: new Date() }).where(eq(webhooks.id, webhookId));
  return secret;
}

export async function deleteWebhook(db: Db, teamId: string, webhookId: string): Promise<typeof webhooks.$inferSelect> {
  const w = await webhookOf(db, teamId, webhookId);
  await db.delete(webhooks).where(eq(webhooks.id, webhookId));
  return w;
}

export interface WebhookPayload {
  id: string;
  type: WebhookEvent;
  created: string;
  team: { id: string };
  data: Record<string, unknown>;
}

/**
 * Queue an event for every active endpoint of the team that wants it. With
 * `fold`, an event about the same thing that is still waiting to go is
 * updated to this one instead (and keeps its place), so saves in a burst
 * send one event. Returns how many endpoints it was queued for.
 */
export async function enqueueWebhookEvent(
  db: Db,
  teamId: string,
  type: WebhookEvent,
  data: Record<string, unknown>,
  opts: { subject?: string; delayMs?: number; fold?: boolean; only?: string } = {},
): Promise<number> {
  const hooks = await db
    .select({ id: webhooks.id, events: webhooks.events })
    .from(webhooks)
    .where(and(eq(webhooks.teamId, teamId), eq(webhooks.active, true), opts.only ? eq(webhooks.id, opts.only) : undefined));
  const wanted = hooks.filter((h) => opts.only || h.events.includes("*") || h.events.includes(type));
  if (!wanted.length) return 0;
  const subject = opts.subject ?? "";
  const now = new Date();
  for (const h of wanted) {
    const payload: WebhookPayload = { id: id("evt"), type, created: now.toISOString(), team: { id: teamId }, data };
    if (opts.fold && subject) {
      const folded = await db
        .update(webhookDeliveries)
        .set({ payload: payload as unknown as Record<string, unknown>, updatedAt: now })
        .where(
          and(
            eq(webhookDeliveries.webhookId, h.id),
            eq(webhookDeliveries.event, type),
            eq(webhookDeliveries.subject, subject),
            eq(webhookDeliveries.state, "pending"),
            eq(webhookDeliveries.attempts, 0),
          ),
        )
        .returning({ id: webhookDeliveries.id });
      if (folded.length) continue;
    }
    await db.insert(webhookDeliveries).values({
      id: id("whd"),
      webhookId: h.id,
      event: type,
      subject,
      payload: payload as unknown as Record<string, unknown>,
      nextAttemptAt: new Date(now.getTime() + (opts.delayMs ?? 0)),
    });
  }
  return wanted.length;
}

export interface DueDelivery {
  id: string;
  webhookId: string;
  url: string;
  secret: string;
  event: string;
  payload: WebhookPayload;
  attempts: number;
}

/**
 * Take up to `limit` deliveries that are due. They are pushed a few minutes
 * into the future while being sent, so another server (or a crash mid-send)
 * picks them up again only if this one never reports back.
 */
export async function claimDueDeliveries(db: Db, limit = 20, now = new Date()): Promise<DueDelivery[]> {
  const at = now.toISOString();
  const res = await db.execute(sql`
    update ${webhookDeliveries} d
       set next_attempt_at = ${at}::timestamptz + interval '5 minutes'
      from ${webhooks} w
     where w.id = d.webhook_id
       and d.id in (
         select id from ${webhookDeliveries}
          where state = 'pending' and next_attempt_at <= ${at}::timestamptz
          order by next_attempt_at
          limit ${limit}
          for update skip locked)
    returning d.id, d.webhook_id, w.url, w.secret, d.event, d.payload, d.attempts`);
  const rows = ((res as { rows?: unknown[] }).rows ?? (res as unknown as unknown[])) as {
    id: string;
    webhook_id: string;
    url: string;
    secret: string;
    event: string;
    payload: WebhookPayload | string;
    attempts: number;
  }[];
  return rows.map((r) => ({
    id: r.id,
    webhookId: r.webhook_id,
    url: r.url,
    secret: r.secret,
    event: r.event,
    payload: typeof r.payload === "string" ? (JSON.parse(r.payload) as WebhookPayload) : r.payload,
    attempts: Number(r.attempts),
  }));
}

/** Record how a send went: done, or retried later, or given up after the last attempt. */
export async function finishDelivery(
  db: Db,
  deliveryId: string,
  result: { ok: boolean; status: number | null; error: string },
  now = new Date(),
): Promise<WebhookDeliveryState> {
  const [d] = await db.select({ attempts: webhookDeliveries.attempts }).from(webhookDeliveries).where(eq(webhookDeliveries.id, deliveryId));
  if (!d) return "failed";
  const attempts = d.attempts + 1;
  const state: WebhookDeliveryState = result.ok ? "succeeded" : attempts >= WEBHOOK_MAX_ATTEMPTS ? "failed" : "pending";
  await db
    .update(webhookDeliveries)
    .set({
      attempts,
      state,
      lastStatus: result.status,
      lastError: result.error.slice(0, 500),
      deliveredAt: result.ok ? now : null,
      nextAttemptAt: state === "pending" ? new Date(now.getTime() + WEBHOOK_RETRY_DELAYS_MS[attempts - 1]!) : now,
      updatedAt: now,
    })
    .where(eq(webhookDeliveries.id, deliveryId));
  return state;
}

export interface DeliveryInfo {
  id: string;
  event: string;
  state: WebhookDeliveryState;
  attempts: number;
  lastStatus: number | null;
  lastError: string;
  createdAt: string;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  payload: Record<string, unknown>;
}

/** An endpoint's latest deliveries, newest first. */
export async function listDeliveries(db: Db, teamId: string, webhookId: string, limit = 50): Promise<DeliveryInfo[]> {
  await webhookOf(db, teamId, webhookId);
  const rows = await db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.webhookId, webhookId))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    event: r.event,
    state: r.state,
    attempts: r.attempts,
    lastStatus: r.lastStatus,
    lastError: r.lastError,
    createdAt: r.createdAt.toISOString(),
    nextAttemptAt: r.state === "pending" ? r.nextAttemptAt.toISOString() : null,
    deliveredAt: r.deliveredAt?.toISOString() ?? null,
    payload: r.payload,
  }));
}

/** Send a delivery again now (a failed one gets a fresh set of attempts). */
export async function redeliver(db: Db, teamId: string, webhookId: string, deliveryId: string): Promise<void> {
  await webhookOf(db, teamId, webhookId);
  const [row] = await db
    .update(webhookDeliveries)
    .set({ state: "pending", attempts: 0, nextAttemptAt: new Date(), updatedAt: new Date() })
    .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.webhookId, webhookId)))
    .returning({ id: webhookDeliveries.id });
  if (!row) throw new NotFoundError("Delivery not found");
}

/** Drop finished deliveries older than `days` (the list only shows recent ones). */
export async function pruneDeliveries(db: Db, days = 30): Promise<void> {
  await db
    .delete(webhookDeliveries)
    .where(and(inArray(webhookDeliveries.state, ["succeeded", "failed"]), lt(webhookDeliveries.updatedAt, new Date(Date.now() - days * 86400_000))));
}

// --------------------------------------------------- what events are about

/** Project, room and flowmap of a sketch (by room id) or flowmap, for an event's `data`. Null when it has no team. */
export async function webhookSubject(
  db: Db,
  kind: "sketch" | "flowmap",
  targetId: string,
): Promise<{ teamId: string; data: Record<string, unknown> } | null> {
  if (kind === "sketch") {
    const [r] = await db
      .select({
        teamId: projects.teamId,
        project: { id: projects.id, name: projects.name, client: projects.client },
        room: { id: rooms.id, name: rooms.name, code: rooms.code, type: rooms.type, sketchName: rooms.sketchName, status: rooms.surveyStatus, sketchRev: rooms.sketchRev, version: rooms.surveyVersion, updatedAt: rooms.updatedAt },
      })
      .from(rooms)
      .innerJoin(projects, eq(projects.id, rooms.projectId))
      .where(eq(rooms.id, targetId));
    if (!r?.teamId) return null;
    return { teamId: r.teamId, data: { project: r.project, room: { ...r.room, updatedAt: r.room.updatedAt.toISOString() } } };
  }
  const [o] = await db
    .select({
      teamId: projects.teamId,
      project: { id: projects.id, name: projects.name, client: projects.client },
      room: { id: rooms.id, name: rooms.name, code: rooms.code, type: rooms.type },
      flowmap: { id: roomOptions.id, name: roomOptions.name, status: roomOptions.status, version: roomOptions.version, updatedAt: roomOptions.updatedAt },
    })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(roomOptions.id, targetId));
  if (!o?.teamId) return null;
  return { teamId: o.teamId, data: { project: o.project, room: o.room, flowmap: { ...o.flowmap, updatedAt: o.flowmap.updatedAt.toISOString() } } };
}

// ------------------------------------------------------ public API reads

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** A team's projects (not in the Trash), by id, a page at a time. `only`: just these ones. */
export async function apiListProjects(db: Db, teamId: string, q: { limit: number; after?: string; only?: string[] }) {
  if (q.only && !q.only.length) return { data: [], next: null };
  const rows = await db
    .select({ p: projects, ownerName: users.name, ownerEmail: users.email })
    .from(projects)
    .leftJoin(users, eq(users.id, projects.ownerId))
    .where(and(eq(projects.teamId, teamId), isNull(projects.deletedAt), q.after ? gt(projects.id, q.after) : undefined, q.only ? inArray(projects.id, q.only) : undefined))
    .orderBy(asc(projects.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  return {
    data: page.map(({ p, ownerName, ownerEmail }) => ({
      id: p.id,
      name: p.name,
      client: p.client,
      site: p.site,
      description: p.description,
      owner: p.ownerId ? { id: p.ownerId, name: ownerName ?? "", email: ownerEmail ?? "" } : null,
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
    })),
    next: rows.length > q.limit ? page[page.length - 1]!.p.id : null,
  };
}

async function teamProject(db: Db, teamId: string, projectId: string) {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.teamId, teamId), isNull(projects.deletedAt)));
  if (!p) throw new NotFoundError("Project not found");
  return p;
}

/** One project with its rooms and each room's flowmaps (no documents). */
export async function apiGetProject(db: Db, teamId: string, projectId: string) {
  const p = await teamProject(db, teamId, projectId);
  const roomRows = await db
    .select({ id: rooms.id, name: rooms.name, code: rooms.code, type: rooms.type, sketchName: rooms.sketchName, description: rooms.description, status: rooms.surveyStatus, sketchRev: rooms.sketchRev, version: rooms.surveyVersion, submittedAt: rooms.surveySubmittedAt, createdAt: rooms.createdAt, updatedAt: rooms.updatedAt })
    .from(rooms)
    .where(and(eq(rooms.projectId, p.id), isNull(rooms.deletedAt)))
    .orderBy(asc(rooms.name));
  const optionRows = roomRows.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, status: roomOptions.status, version: roomOptions.version, basedOnRev: roomOptions.basedOnRev, createdAt: roomOptions.createdAt, updatedAt: roomOptions.updatedAt })
        .from(roomOptions)
        .where(and(inArray(roomOptions.roomId, roomRows.map((r) => r.id)), isNull(roomOptions.deletedAt)))
        .orderBy(asc(roomOptions.name))
    : [];
  return {
    id: p.id,
    name: p.name,
    client: p.client,
    site: p.site,
    description: p.description,
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
    rooms: roomRows.map((r) => ({
      ...r,
      submittedAt: iso(r.submittedAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      flowmaps: optionRows
        .filter((o) => o.roomId === r.id)
        .map(({ roomId: _r, ...o }) => ({ ...o, createdAt: iso(o.createdAt), updatedAt: iso(o.updatedAt) })),
    })),
  };
}

/** A room and its sketch (the survey document). */
export async function apiGetRoom(db: Db, teamId: string, roomId: string) {
  const [r] = await db
    .select({ r: rooms, teamId: projects.teamId, projectDeleted: projects.deletedAt })
    .from(rooms)
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(rooms.id, roomId));
  if (!r || r.teamId !== teamId || r.r.deletedAt || r.projectDeleted) throw new NotFoundError("Room not found");
  const x = r.r;
  return {
    id: x.id,
    projectId: x.projectId,
    name: x.name,
    code: x.code,
    type: x.type,
    sketchName: x.sketchName,
    description: x.description,
    status: x.surveyStatus,
    sketchRev: x.sketchRev,
    version: x.surveyVersion,
    surveyedBy: x.surveyedBy,
    submittedAt: iso(x.surveySubmittedAt),
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    sketch: x.survey,
  };
}

/** A flowmap and its design document. */
export async function apiGetFlowmap(db: Db, teamId: string, optionId: string) {
  const [o] = await db
    .select({ o: roomOptions, projectId: projects.id, teamId: projects.teamId, roomDeleted: rooms.deletedAt, projectDeleted: projects.deletedAt })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(roomOptions.id, optionId));
  if (!o || o.teamId !== teamId || o.o.deletedAt || o.roomDeleted || o.projectDeleted) throw new NotFoundError("Flowmap not found");
  const x = o.o;
  return {
    id: x.id,
    projectId: o.projectId,
    roomId: x.roomId,
    name: x.name,
    status: x.status,
    version: x.version,
    basedOnRev: x.basedOnRev,
    createdAt: iso(x.createdAt),
    updatedAt: iso(x.updatedAt),
    design: x.design,
  };
}
