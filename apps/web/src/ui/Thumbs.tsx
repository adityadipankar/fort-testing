import type { Option, ProjectCover } from "@signal/client";
import type { DeviceObject, RoomDesign } from "@signal/core";
import { sketchSvg } from "@signal/report";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

/*
 * Drawing-sheet thumbnails for the project gallery: each card is a small sheet
 * showing the real drawing (the survey sketch or a sketch of the signal flow),
 * with a title block along the bottom, like a page from a drawing set.
 */

const W = 300;
const SHEET_H = 200;
const BLOCK_H = 34;
const DRAW_H = SHEET_H - BLOCK_H;

const SIGNAL_LABEL: Record<string, string> = { analog_audio: "AUDIO", poe: "POE", hdbaset: "HDBT", displayport: "DP", ethernet: "LAN" };
const signalLabel = (s: string) => (SIGNAL_LABEL[s] ?? s).toUpperCase();

/** Design documents for the thumbnails, fetched once per option version. */
const designs = new Map<string, Promise<RoomDesign>>();
function useOptionDesign(id: string, version: number): RoomDesign | null {
  const key = `${id}@${version}`;
  const [design, setDesign] = useState<{ key: string; d: RoomDesign } | null>(null);
  useEffect(() => {
    let live = true;
    if (!designs.has(key)) designs.set(key, api.option(id).then((o: Option) => o.design));
    designs.get(key)!.then(
      (d) => live && setDesign({ key, d }),
      () => designs.delete(key),
    );
    return () => {
      live = false;
    };
  }, [id, key]);
  return design?.key === key ? design.d : null;
}

function TitleBlock({ title, sub, sheet }: { title: string; sub: string; sheet: string }) {
  const y = DRAW_H;
  return (
    <g className="th-block">
      <line className="th-rule" x1="0" y1={y} x2={W} y2={y} />
      <line className="th-rule" x1={W - 62} y1={y} x2={W - 62} y2={SHEET_H} />
      <text className="th-title" x="12" y={y + 15}>
        {title.length > 34 ? `${title.slice(0, 33)}…` : title}
      </text>
      <text className="th-sub" x="12" y={y + 27}>
        {sub}
      </text>
      <text className="th-sheet" x={W - 12} y={y + 23} textAnchor="end">
        {sheet}
      </text>
    </g>
  );
}

function EmptyFrame({ label }: { label: string }) {
  return (
    <g>
      <rect className="th-empty" x="20" y="18" width={W - 40} height={DRAW_H - 36} rx="6" />
      <text className="th-sub" x={W / 2} y={DRAW_H / 2 + 3} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

const isBlank = (d: RoomDesign) => !d.areas.length && !d.objects.length && !d.sketch.shapes.length && !d.sketch.fixtures.length;

/** The signal flow sketched from the design: field devices on the left, cabled to the rack on the right. */
function FlowDrawing({ design }: { design: RoomDesign }) {
  const layout = useMemo(() => {
    const byId = new Map(design.objects.map((o) => [o.id, o]));
    const degree = new Map<string, number>();
    for (const c of design.connections)
      for (const id of [c.from.objectId, c.to.objectId]) degree.set(id, (degree.get(id) ?? 0) + 1);
    const rank = (a: DeviceObject, b: DeviceObject) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0);
    const field = design.objects.filter((o) => o.placement.kind !== "rack").sort(rank);
    const racked = design.objects.filter((o) => o.placement.kind === "rack").sort(rank);
    const left = field.slice(0, 4);
    // No rack yet: the right column is simply the next devices in the room.
    const right = (racked.length ? racked : field.slice(4)).slice(0, 4);
    const rackName = design.racks[0]?.name ?? (racked.length ? "Equipment rack" : "");
    const leftIdx = new Map(left.map((o, i) => [o.id, i]));
    const rightIdx = new Map(right.map((o, i) => [o.id, i]));
    const portSignal = (objectId: string, portId: string) => byId.get(objectId)?.ports.find((p) => p.id === portId)?.signal ?? "other";
    const cables = design.connections
      .map((c) => {
        const l = leftIdx.has(c.from.objectId) ? c.from : leftIdx.has(c.to.objectId) ? c.to : null;
        const r = rightIdx.has(c.from.objectId) ? c.from : rightIdx.has(c.to.objectId) ? c.to : null;
        if (!l || !r || l === r) return null;
        return { id: c.id, l: leftIdx.get(l.objectId)!, r: rightIdx.get(r.objectId)!, signal: portSignal(l.objectId, l.portId) };
      })
      .filter((c): c is NonNullable<typeof c> => !!c)
      .slice(0, 6);
    return { left, right, rackName, cables, total: design.objects.length };
  }, [design]);

  if (!layout.total) return <EmptyFrame label="Empty flowmap" />;

  const nodeW = 104;
  const nodeH = 26;
  const rowY = (i: number, n: number) => 16 + ((DRAW_H - 32 - nodeH) * (n === 1 ? 0.5 : i / (n - 1)));
  const leftX = 14;
  const rackX = W - 14 - 112;
  const rackY = 14;
  const rackH = DRAW_H - 28;
  const slotY = (i: number) => rackY + 24 + i * 26;
  const nodeY = (i: number) => rowY(i, layout.left.length);

  // Label a couple of cables, skipping any whose label would sit on another's.
  const labelled: number[] = [];
  return (
    <g>
      {layout.cables.map((c, i) => {
        const x1 = leftX + nodeW;
        const y1 = nodeY(c.l) + nodeH / 2;
        const x2 = rackX;
        const y2 = slotY(c.r) + 9;
        const mx = (x1 + x2) / 2;
        const ly = (y1 + y2) / 2 - 4;
        const label = labelled.length < 2 && labelled.every((y) => Math.abs(y - ly) >= 14);
        if (label) labelled.push(ly);
        return (
          <g key={c.id}>
            <path className={`hd-cable th-cable${i % 3 === 1 ? " alt" : ""}`} d={`M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} />
            {label && (
              <text className="hd-cable-label th-cable-label" x={mx} y={ly} textAnchor="middle">
                {signalLabel(c.signal)}
              </text>
            )}
          </g>
        );
      })}
      {layout.left.map((o, i) => (
        <g key={o.id} transform={`translate(${leftX} ${nodeY(i)})`}>
          <rect className="hd-node" width={nodeW} height={nodeH} rx="5" />
          <text className="th-node" x="8" y="11">
            {o.name.length > 16 ? `${o.name.slice(0, 15)}…` : o.name}
          </text>
          <text className="th-code" x="8" y="21">
            {o.ref}
          </text>
          <circle className="hd-port" cx={nodeW} cy={nodeH / 2} r="2.5" />
        </g>
      ))}
      {layout.right.length > 0 && (
        <g transform={`translate(${rackX} ${rackY})`}>
          <rect className="hd-node hd-rack" width="112" height={rackH} rx="6" />
          <text className="th-node" x="8" y="14">
            {layout.rackName || "Other devices"}
          </text>
          {layout.right.map((o, i) => (
            <g key={o.id} transform={`translate(8 ${slotY(i) - rackY})`}>
              <rect className="hd-slot" width="96" height="18" rx="3" />
              <text className="th-code" x="6" y="12">
                {o.name.length > 14 ? `${o.name.slice(0, 13)}…` : o.name}
              </text>
              <circle className="hd-port" cx="-8" cy="9" r="2.5" />
            </g>
          ))}
        </g>
      )}
    </g>
  );
}

/** A flowmap option as a sheet: its signal flow, with the option and sheet number in the title block. */
export function FlowThumb({ optionId, version, title, sub, sheet }: { optionId: string; version: number; title: string; sub: string; sheet: string }) {
  const design = useOptionDesign(optionId, version);
  return (
    <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`Signal flow preview: ${title}`}>
      <rect className="th-sheet-bg" width={W} height={SHEET_H} />
      {design ? <FlowDrawing design={design} /> : <rect className="th-loading" x="14" y="14" width={W - 28} height={DRAW_H - 28} rx="6" />}
      <TitleBlock title={title} sub={sub} sheet={sheet} />
    </svg>
  );
}

const surveys = new Map<string, Promise<RoomDesign>>();
function useRoomSurvey(id: string, stamp: string): RoomDesign | null {
  const key = `${id}@${stamp}`;
  const [survey, setSurvey] = useState<{ key: string; d: RoomDesign } | null>(null);
  useEffect(() => {
    let live = true;
    if (!surveys.has(key)) surveys.set(key, api.room(id).then((r) => r.survey));
    surveys.get(key)!.then(
      (d) => live && setSurvey({ key, d }),
      () => surveys.delete(key),
    );
    return () => {
      live = false;
    };
  }, [id, key]);
  return survey?.key === key ? survey.d : null;
}

/** The room's site survey as a sheet: the plan sketch, with the survey sheet number. */
export function SurveyThumb({ roomId, stamp, title, sub, sheet }: { roomId: string; stamp: string; title: string; sub: string; sheet: string }) {
  const design = useRoomSurvey(roomId, stamp);
  const blank = !!design && isBlank(design);
  const plan = useMemo(() => (design && !isBlank(design) ? sketchSvg(design, { width: W, height: DRAW_H }) : ""), [design]);
  return (
    <div className="thumb-stack">
      {plan ? <div className="thumb-plan" dangerouslySetInnerHTML={{ __html: plan }} /> : null}
      <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`Survey preview: ${title}`}>
        {!design && <rect className="th-loading" x="14" y="14" width={W - 28} height={DRAW_H - 28} rx="6" />}
        {blank && <EmptyFrame label="No survey yet" />}
        <TitleBlock title={title} sub={sub} sheet={sheet} />
      </svg>
    </div>
  );
}

/** A project's cover: its latest flowmap or survey sheet, or a blank sheet for a new project. */
export function ProjectCoverThumb({ cover, name }: { cover: ProjectCover | null; name: string }) {
  if (cover?.kind === "flow")
    return <FlowThumb optionId={cover.optionId} version={cover.version} title={`${cover.roomName} · ${cover.optionName}`} sub={[cover.roomCode, "Signal flow"].filter(Boolean).join(" · ")} sheet={cover.sheet} />;
  if (cover?.kind === "survey")
    return <SurveyThumb roomId={cover.roomId} stamp={cover.stamp} title={cover.roomName} sub={[cover.roomCode, "Site survey"].filter(Boolean).join(" · ")} sheet="SV-01" />;
  return (
    <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`New project: ${name}`}>
      <rect className="th-sheet-bg" width={W} height={SHEET_H} />
      <EmptyFrame label="No rooms yet" />
      <TitleBlock title={name} sub="Cover sheet" sheet="00" />
    </svg>
  );
}
