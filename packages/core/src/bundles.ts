import type { Connection, DeviceObject, PortRef, RoomDesign } from "./model";

/**
 * Which cables on a flowmap run together. Cables between the same two places
 * (areas or racks) share a trunk, as they would share a conduit; inside one
 * place, the cables fanning out from one device do. Power keeps to itself, away
 * from signal. Worked out from the design each time, so nothing is stored; the
 * routing itself is in routing.ts.
 */

/** A bundle key per cable, for every cable that has at least one other to run with. */
export function cableBundles(design: RoomDesign): Map<string, string> {
  const objects = new Map(design.objects.map((o) => [o.id, o]));
  const place = (o: DeviceObject) => (o.placement.kind === "area" ? `area:${o.placement.areaId}` : o.placement.kind === "rack" ? `rack:${o.placement.rackId}` : `object:${o.id}`);
  const carriesPower = (r: PortRef) => objects.get(r.objectId)?.ports.find((p) => p.id === r.portId)?.signal === "power";
  const cables = design.connections.flatMap((c) => {
    const [a, b] = [objects.get(c.from.objectId), objects.get(c.to.objectId)];
    if (!a || !b || a === b) return [];
    const kind = carriesPower(c.from) || carriesPower(c.to) ? "power" : "signal";
    return [{ c, kind, places: [place(a), place(b)].sort() as [string, string] }];
  });
  // Inside one place: how many cables of a kind each device has there, so a fan-out gathers round its hub.
  const inside = new Map<string, number>();
  const hubKey = (kind: string, objectId: string) => `${kind}|${objectId}`;
  for (const { c, kind, places } of cables)
    if (places[0] === places[1]) for (const r of [c.from, c.to]) inside.set(hubKey(kind, r.objectId), (inside.get(hubKey(kind, r.objectId)) ?? 0) + 1);
  const count = (kind: string, c: Connection, end: "from" | "to") => inside.get(hubKey(kind, c[end].objectId)) ?? 0;

  const byKey = new Map<string, string[]>();
  for (const { c, kind, places } of cables) {
    const hub = count(kind, c, "to") > count(kind, c, "from") ? c.to.objectId : c.from.objectId;
    const key = places[0] === places[1] ? `${kind}|${places[0]}|${hub}` : `${kind}|${places[0]}|${places[1]}`;
    byKey.set(key, [...(byKey.get(key) ?? []), c.id]);
  }
  const out = new Map<string, string>();
  for (const [key, ids] of byKey) if (ids.length > 1) for (const id of ids) out.set(id, key);
  return out;
}

/** Cable IDs as a drawing lists them: "C-001–C-004, C-007". Past `most` parts the rest are counted ("+3"). */
export function cableIdRanges(tags: string[], most = 3): string {
  const parsed = [...new Set(tags)]
    .map((tag) => {
      const m = /^(.*?)(\d+)(\D*)$/.exec(tag);
      return { tag, stem: m ? `${m[1]}#${m[3]}` : tag, n: m ? Number(m[2]) : NaN };
    })
    .sort((a, b) => a.stem.localeCompare(b.stem) || a.n - b.n);
  const runs: (typeof parsed)[] = [];
  for (const t of parsed) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    if (prev && prev.stem === t.stem && t.n === prev.n + 1) run!.push(t);
    else runs.push([t]);
  }
  // Two in a row read better as a list than as a range.
  const parts = runs.flatMap((r) => (r.length > 2 ? [{ text: `${r[0]!.tag}–${r[r.length - 1]!.tag}`, size: r.length }] : r.map((t) => ({ text: t.tag, size: 1 }))));
  const shown = parts.length > most ? parts.slice(0, most - 1) : parts;
  const rest = parts.slice(shown.length).reduce((s, p) => s + p.size, 0);
  return shown.map((p) => p.text).join(", ") + (rest ? ` +${rest}` : "");
}

/**
 * What a trunk's label says: how many cables, their type when they are all the
 * same ("4 × CAT6A"), and their IDs. `typeOf` names one cable's type.
 */
export function trunkText(cables: Connection[], typeOf: (c: Connection) => string, opts: { ids?: boolean } = {}): string {
  const types = new Set(cables.map(typeOf));
  const type = types.size === 1 ? [...types][0]! : "";
  const ids = opts.ids === false ? "" : cableIdRanges(cables.flatMap((c) => (c.cable.tag ? [c.cable.tag] : [])));
  return `${type ? `${cables.length} × ${type}` : `${cables.length} cables`}${ids ? ` · ${ids}` : ""}`;
}
