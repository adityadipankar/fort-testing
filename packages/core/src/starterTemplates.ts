import { STARTER_GROUPS, TemplateBuilder, type NewId, type StarterGroup, type StarterSpec } from "./starterBuilder";
import type { RoomDesign } from "./model";
import { surveyOnly } from "./ops";
import { COVER_PRESETS, type CoverPresetId } from "./proposal";
import type { RoomTemplateContent } from "./roomTemplate";
import { BUILDING_STARTERS } from "./starters/building";
import { CORE_STARTERS } from "./starters/core";
import { EDUCATION_STARTERS } from "./starters/education";
import { GOVERNMENT_STARTERS } from "./starters/government";
import { HOSPITALITY_STARTERS } from "./starters/hospitality";
import { MEETING_STARTERS } from "./starters/meeting";
import { RESIDENTIAL_STARTERS } from "./starters/residential";
import { SECURITY_STARTERS } from "./starters/security";
import { VENUE_STARTERS } from "./starters/venue";

export { STARTER_GROUPS, type StarterGroup } from "./starterBuilder";

/**
 * Built-in starter templates: one ready flowmap for each kind of room or
 * system AV, security and home integrators design most. Each is a typical
 * design a team would start from: the devices with their ports, the cables
 * between them, a rack filled with the head-end gear and power from rack PDUs
 * and room outlets. Everything is a brand-neutral item type, so the team
 * types in brands, models and prices as the design firms up.
 *
 * Templates are built in code (not stored), with fresh ids every time one is
 * used. Ids are "starter:<template id>". A template whose id matches a
 * built-in cover picture (COVER_PRESETS) shows that picture, served by the
 * web app from /proposal-covers/<id>.webp; the others show a small drawing
 * of their flowmap.
 */

export const STARTER_PREFIX = "starter:";
export const isStarterTemplateId = (id: string) => id.startsWith(STARTER_PREFIX);

const ALL = [
  ...CORE_STARTERS,
  ...MEETING_STARTERS,
  ...EDUCATION_STARTERS,
  ...VENUE_STARTERS,
  ...HOSPITALITY_STARTERS,
  ...GOVERNMENT_STARTERS,
  ...RESIDENTIAL_STARTERS,
  ...SECURITY_STARTERS,
  ...BUILDING_STARTERS,
];
/** Group by group, the pictured ones first in each. */
const SPECS: StarterSpec[] = STARTER_GROUPS.flatMap((g) => ALL.filter((s) => s.group === g.id));

const coverOf = (id: string): CoverPresetId | null => COVER_PRESETS.find((p) => p.id === id)?.id ?? null;

export interface StarterTemplate {
  /** "starter:<template id>". */
  id: string;
  /** The built-in cover picture of this kind of room, or null when there is none yet. */
  cover: CoverPresetId | null;
  group: StarterGroup;
  name: string;
  description: string;
  /** Counts on the card: devices, cables, rack size. */
  deviceCount: number;
  cableCount: number;
  rackU: number | null;
  /** The flowmap in outline, for a small drawing of it on cards without a cover picture. */
  outline: StarterOutline;
}

/** How a flowmap hangs together: how many devices each place holds, and which places are cabled together. */
export interface StarterOutline {
  /** Devices in each area, in the order the flowmap shows them. */
  areas: number[];
  /** Devices in the rack; 0 without one. */
  rack: number;
  /** Cables from one place to another, by index into `areas`; `areas.length` is the rack. */
  links: { from: number; to: number; cables: number }[];
}

function outlineOf(d: RoomDesign): StarterOutline {
  const spot = new Map(d.objects.map((o) => [o.id, o.placement.kind === "area" ? d.areas.findIndex((a) => o.placement.kind === "area" && a.id === o.placement.areaId) : d.areas.length]));
  const links = new Map<string, StarterOutline["links"][number]>();
  for (const c of d.connections) {
    const [from, to] = [spot.get(c.from.objectId)!, spot.get(c.to.objectId)!].sort((a, b) => a - b) as [number, number];
    if (from === to) continue;
    const link = links.get(`${from}-${to}`) ?? { from, to, cables: 0 };
    link.cables++;
    links.set(`${from}-${to}`, link);
  }
  const count = (i: number) => [...spot.values()].filter((x) => x === i).length;
  return { areas: d.areas.map((_, i) => count(i)), rack: count(d.areas.length), links: [...links.values()] };
}

let counter = 0;
const testId: NewId = (prefix) => `${prefix}_${(++counter).toString(36)}`;

/** Every built-in starter template, group by group (STARTER_GROUPS). */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = SPECS.map((s) => {
  const design = buildDesign(s, testId);
  return {
    id: `${STARTER_PREFIX}${s.id}`,
    cover: coverOf(s.id),
    group: s.group,
    name: s.name,
    description: s.description,
    deviceCount: design.objects.length,
    cableCount: design.connections.length,
    rackU: design.racks[0]?.sizeU ?? null,
    outline: outlineOf(design),
  };
});

function buildDesign(s: StarterSpec, newId: NewId): RoomDesign {
  const b = new TemplateBuilder(newId, { runM: s.runM, size: s.size, rackName: s.rackName, rackLocation: s.rackLocation, cables: s.cables });
  s.build(b);
  return b.build();
}

const specOf = (id: string) => SPECS.find((s) => `${STARTER_PREFIX}${s.id}` === id || s.id === id);

/** A starter template's flowmap, with fresh ids. Undefined for an unknown id. */
export function starterTemplateDesign(id: string, newId: NewId): RoomDesign | undefined {
  const s = specOf(id);
  return s && buildDesign(s, newId);
}

/**
 * A starter template as room template content: the sketch a surveyor would
 * have drawn (areas and room devices, no ports, cables or rack) and one flowmap.
 */
export function starterTemplateContent(id: string, newId: NewId): (RoomTemplateContent & { name: string }) | undefined {
  const s = specOf(id);
  if (!s) return undefined;
  const design = buildDesign(s, newId);
  return { name: s.name, description: s.description, type: s.roomType, sketch: surveyOnly(design), flowmaps: [{ name: "Option A", design }] };
}
