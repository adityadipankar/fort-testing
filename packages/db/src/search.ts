import { and, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { OBJECT_TYPES, type Product, type RoomDesign } from "@signal/core";
import type { Db } from "./client";
import { projects, roomOptions, rooms } from "./schema";

/**
 * Dashboard search: one box that finds projects, site surveys, flowmaps and
 * the things drawn inside them (objects, areas, racks) across a team.
 */
export type SearchKind = "project" | "survey" | "flowmap" | "object";

export type SearchHit = {
  kind: SearchKind;
  /** Unique within one result list. */
  key: string;
  /** Project id, room id (survey), option id (flowmap), or the object's own id. */
  id: string;
  title: string;
  /** A second line: where it is, or what the match was on. */
  detail: string;
  /** Objects: what was found. */
  objectKind?: "device" | "area" | "rack";
  /** Objects: the OBJECT_TYPES key, for its icon. */
  objectType?: string;
  /** Objects: found in a survey or a flowmap. */
  source?: "survey" | "flowmap";
  projectId: string;
  projectName: string;
  roomId?: string;
  roomName?: string;
  roomCode?: string;
  optionId?: string;
  optionName?: string;
  editedAt: Date;
  score: number;
};

export type SearchResults = {
  query: string;
  /** All matches, before the limit. */
  total: number;
  counts: Record<SearchKind, number>;
  hits: SearchHit[];
};

const MAX_QUERY = 100;

/** Words of the query, lower-cased; every one must match somewhere for a hit. */
export function searchTerms(q: string): string[] {
  return q.trim().slice(0, MAX_QUERY).toLowerCase().split(/\s+/).filter(Boolean);
}

/** Field text with its weight: the main name counts most, notes least. */
type Field = [text: string | undefined, weight: number];

/** How well one term matches one field: whole field, start, start of a word, anywhere. */
function termScore(term: string, text: string): number {
  const t = text.toLowerCase();
  if (t === term) return 100;
  if (t.startsWith(term)) return 80;
  const i = t.indexOf(term);
  if (i < 0) return 0;
  return /[^a-z0-9]/.test(t[i - 1] ?? "") ? 60 : 40;
}

/** 0 when some term matches no field; otherwise the summed best match of each term. */
export function scoreFields(terms: string[], fields: Field[]): number {
  let total = 0;
  for (const term of terms) {
    let best = 0;
    for (const [text, weight] of fields) if (text) best = Math.max(best, termScore(term, text) * weight);
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** The first field that matched any term, for the "matched on" note. */
function matchedLabel(terms: string[], fields: [string | undefined, string][]): string | undefined {
  for (const [text, label] of fields) if (text && terms.some((t) => text.toLowerCase().includes(t))) return label;
  return undefined;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const KIND_BONUS: Record<SearchKind, number> = { project: 8, survey: 4, flowmap: 4, object: 0 };
const AREA_LABEL: Record<string, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

/**
 * Search the team's projects, surveys, flowmaps and their contents. Rooms and
 * flowmaps are narrowed in SQL first (by name, or their document's text, or a
 * product or object type whose label matches), then scored here.
 */
export async function searchTeam(db: Db, teamId: string, query: string, catalog: readonly Product[], limit = 8, allowed?: ReadonlySet<string>): Promise<SearchResults> {
  const terms = searchTerms(query);
  const counts: Record<SearchKind, number> = { project: 0, survey: 0, flowmap: 0, object: 0 };
  if (!terms.length) return { query, total: 0, counts, hits: [] };

  // Labels that live outside the documents: the retired catalog's products (older designs) and object type names.
  const productText = (p: Product) => `${p.brand} ${p.model} ${p.name} ${p.sku}`;
  const products = new Map(catalog.map((p) => [p.id, p]));
  const typeLabel = new Map(OBJECT_TYPES.map((t) => [t.key, t.label]));
  const anyTerm = (text: string) => terms.some((t) => text.toLowerCase().includes(t));
  const productIds = catalog.filter((p) => anyTerm(productText(p))).map((p) => p.id).slice(0, 60);
  const typeKeys = OBJECT_TYPES.filter((t) => anyTerm(t.label)).map((t) => t.key);

  // Things in the Trash are left out.
  // Only projects this person can open (`allowed`), or else the team's.
  const scope = allowed ? (allowed.size ? inArray(projects.id, [...allowed]) : sql`false`) : eq(projects.teamId, teamId);
  const teamProjects = await db.select().from(projects).where(and(scope, isNull(projects.deletedAt)));
  if (!teamProjects.length) return { query, total: 0, counts, hits: [] };
  const projectById = new Map(teamProjects.map((p) => [p.id, p]));
  const projectIds = teamProjects.map((p) => p.id);

  const docHas = (doc: typeof rooms.survey | typeof roomOptions.design) => {
    const ors: SQL[] = terms.map((t) => sql`${doc}::text ilike ${`%${escapeLike(t)}%`}`);
    for (const id of [...productIds, ...typeKeys]) ors.push(sql`${doc}::text like ${`%"${escapeLike(id)}"%`}`);
    return or(...ors)!;
  };
  const named = (col: typeof roomOptions.name) => or(...terms.map((t) => ilike(col, `%${escapeLike(t)}%`)))!;

  const allRooms = await db
    .select({ id: rooms.id, projectId: rooms.projectId, name: rooms.name, code: rooms.code, updatedAt: rooms.updatedAt })
    .from(rooms)
    .where(and(inArray(rooms.projectId, projectIds), isNull(rooms.deletedAt)));
  const roomById = new Map(allRooms.map((r) => [r.id, r]));
  const roomIds = allRooms.map((r) => r.id);

  const surveyRows = roomIds.length
    ? await db
        .select({ id: rooms.id, survey: rooms.survey })
        .from(rooms)
        .where(and(inArray(rooms.id, roomIds), docHas(rooms.survey)))
    : [];
  const optionRows = roomIds.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, updatedAt: roomOptions.updatedAt, design: roomOptions.design })
        .from(roomOptions)
        .where(and(inArray(roomOptions.roomId, roomIds), isNull(roomOptions.deletedAt), or(named(roomOptions.name), docHas(roomOptions.design))))
    : [];
  // Flowmaps whose own name doesn't match still count when their room's does.
  const optionNames = roomIds.length
    ? await db.select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, updatedAt: roomOptions.updatedAt }).from(roomOptions).where(and(inArray(roomOptions.roomId, roomIds), isNull(roomOptions.deletedAt)))
    : [];

  const hits: SearchHit[] = [];
  const add = (hit: Omit<SearchHit, "score">, score: number) => {
    if (score > 0) hits.push({ ...hit, score: score + KIND_BONUS[hit.kind] });
  };

  for (const p of teamProjects) {
    const score = scoreFields(terms, [
      [p.name, 1],
      [p.client, 0.7],
      [p.site, 0.7],
      [p.description, 0.4],
    ]);
    add({ kind: "project", key: `project:${p.id}`, id: p.id, title: p.name, detail: [p.client, p.site].filter(Boolean).join(" · "), projectId: p.id, projectName: p.name, editedAt: p.updatedAt }, score);
  }

  for (const r of allRooms) {
    const p = projectById.get(r.projectId)!;
    const score = scoreFields(terms, [
      [r.name, 1],
      [r.code, 0.9],
      ["Sketch", 0.5],
      ["Site survey", 0.5],
      [p.name, 0.5],
    ]);
    add(
      { kind: "survey", key: `survey:${r.id}`, id: r.id, title: r.name, detail: `Sketch · ${p.name}`, projectId: p.id, projectName: p.name, roomId: r.id, roomName: r.name, roomCode: r.code, editedAt: r.updatedAt },
      // Only on the room itself: a project-name match alone would list every room in it.
      scoreFields(terms, [[r.name, 1], [r.code, 1], ["sketch", 1], ["survey", 1]]) ? score : 0,
    );
  }

  for (const o of optionNames) {
    const r = roomById.get(o.roomId)!;
    const p = projectById.get(r.projectId)!;
    const score = scoreFields(terms, [
      [o.name, 1],
      [r.name, 0.8],
      [r.code, 0.8],
      ["Flowmap signal flow", 0.5],
    ]);
    add(
      { kind: "flowmap", key: `flowmap:${o.id}`, id: o.id, title: o.name, detail: `${r.name} · ${p.name}`, projectId: p.id, projectName: p.name, roomId: r.id, roomName: r.name, roomCode: r.code, optionId: o.id, optionName: o.name, editedAt: o.updatedAt },
      score,
    );
  }

  /** Objects, areas and racks inside one document. */
  const scan = (design: RoomDesign, where: { source: "survey" | "flowmap"; roomId: string; optionId?: string; optionName?: string; editedAt: Date }) => {
    const r = roomById.get(where.roomId)!;
    const p = projectById.get(r.projectId)!;
    const base = {
      kind: "object" as const,
      source: where.source,
      projectId: p.id,
      projectName: p.name,
      roomId: r.id,
      roomName: r.name,
      roomCode: r.code,
      optionId: where.optionId,
      optionName: where.optionName,
      editedAt: where.editedAt,
    };
    const fileName = where.source === "survey" ? `${r.name} survey` : `${r.name} · ${where.optionName}`;
    const keyBase = where.optionId ?? `survey-${r.id}`;
    const areaName = new Map(design.areas.map((a) => [a.id, a.name]));
    const rackName = new Map(design.racks.map((k) => [k.id, k.name]));

    for (const o of design.objects) {
      const product = o.productId ? (design.products?.[o.productId] ?? products.get(o.productId)) : undefined;
      const type = typeLabel.get(o.objectType);
      const fields: [string | undefined, string, number][] = [
        [o.name, "Name", 1],
        [o.ref, "Reference", 0.9],
        [product && [product.brand, product.model].filter(Boolean).join(" "), "Product", 0.85],
        [product?.name, "Product", 0.7],
        [product?.sku, "SKU", 0.7],
        [type, "Type", 0.6],
        [o.notes, "Notes", 0.4],
      ];
      const score = scoreFields(terms, fields.map(([t, , w]) => [t, w]));
      if (!score) continue;
      const placed = o.placement.kind === "area" ? areaName.get(o.placement.areaId) : o.placement.kind === "rack" ? rackName.get(o.placement.rackId) : undefined;
      const matched = matchedLabel(terms, fields.map(([t, l]) => [t, l]));
      const what = matched === "Product" || matched === "SKU" ? product && `${product.brand} ${product.model}` : matched === "Notes" ? "Matched in notes" : undefined;
      add(
        { ...base, key: `object:${keyBase}:${o.id}`, id: o.id, objectKind: "device", objectType: o.objectType, title: `${o.ref} ${o.name}`, detail: [what, placed, fileName].filter(Boolean).join(" · ") },
        score,
      );
    }
    for (const a of design.areas) {
      const score = scoreFields(terms, [
        [a.name, 1],
        [AREA_LABEL[a.kind], 0.5],
        [a.notes, 0.4],
      ]);
      add({ ...base, key: `area:${keyBase}:${a.id}`, id: a.id, objectKind: "area", title: a.name, detail: `${AREA_LABEL[a.kind] ?? "Area"} · ${fileName}` }, score);
    }
    for (const k of design.racks) {
      const product = k.productId ? (design.products?.[k.productId] ?? products.get(k.productId)) : undefined;
      const score = scoreFields(terms, [
        [k.name, 1],
        [k.ref, 0.9],
        ["rack", 0.6],
        [product && `${product.brand} ${product.model}`, 0.8],
        [k.location, 0.5],
      ]);
      add({ ...base, key: `rack:${keyBase}:${k.id}`, id: k.id, objectKind: "rack", title: `${k.ref} ${k.name}`, detail: `${k.sizeU}U rack · ${fileName}` }, score);
    }
  };

  for (const s of surveyRows) {
    const r = roomById.get(s.id)!;
    scan(s.survey, { source: "survey", roomId: r.id, editedAt: r.updatedAt });
  }
  for (const o of optionRows) scan(o.design, { source: "flowmap", roomId: o.roomId, optionId: o.id, optionName: o.name, editedAt: o.updatedAt });

  hits.sort((a, b) => b.score - a.score || b.editedAt.getTime() - a.editedAt.getTime());
  for (const h of hits) counts[h.kind]++;
  return { query, total: hits.length, counts, hits: hits.slice(0, Math.max(1, Math.min(limit, 500))) };
}
