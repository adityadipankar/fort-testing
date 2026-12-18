import type { Option, ProjectCover } from "@signal/client";
import type { Product, RoomDesign } from "@signal/core";
import { sketchSvg } from "@signal/report";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type CanvasControls } from "../editor/Canvas";
import { api } from "../api";
import { onAccountChange } from "../session";

/*
 * Drawing-sheet thumbnails for the project gallery: each card is a small sheet
 * showing the real drawing (the survey sketch or a sketch of the signal flow),
 * with a title block along the bottom, like a page from a drawing set.
 * Flowmaps are a live snapshot of the signal flow map; surveys are the room
 * plan with its objects, so the two never look alike.
 */

const W = 300;
const SHEET_H = 200;
const BLOCK_H = 34;
const DRAW_H = SHEET_H - BLOCK_H;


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
      <rect className="th-sheet-bg" x="0" y={y} width={W} height={BLOCK_H} />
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

/** The catalog, fetched once, so map cards can show their products. */
let catalog: Promise<Map<string, Product>> | null = null;
function useLookup() {
  const [map, setMap] = useState<Map<string, Product> | null>(null);
  useEffect(() => {
    let live = true;
    catalog ??= api.products().then((ps) => new Map(ps.map((x) => [x.id, x])));
    catalog.then(
      (m) => live && setMap(m),
      () => (catalog = null),
    );
    return () => {
      live = false;
    };
  }, []);
  return map;
}

const noop = () => {};
const none = new Set<string>();

/** A still of the flowmap exactly as it looks in the editor: areas, cards, rack and cables, scaled to fit. */
function MapSnapshot({ design }: { design: RoomDesign }) {
  const products = useLookup();
  const zoomRef = useRef<CanvasControls | null>(null);
  const lookup = useCallback((id: string) => products?.get(id), [products]);
  if (!products) return null;
  return (
    <div className="thumb-map" inert aria-hidden>
      <Canvas
        snapshot
        design={design}
        lookup={lookup}
        selection={null}
        readOnly
        picking={null}
        issueIds={none}
        zoomRef={zoomRef}
        onZoomChange={noop}
        tool="select"
        select={noop}
        portClick={noop}
        connectPorts={noop}
        addProduct={noop}
        addPort={noop}
        freeSlot={noop}
        addObject={noop}
        rename={noop}
        onLayout={noop}
      />
    </div>
  );
}

/** A flowmap option as a sheet: a snapshot of its signal flow map, with the option and sheet number in the title block. */
export function FlowThumb({ optionId, version, title, sub, sheet }: { optionId: string; version: number; title: string; sub: string; sheet: string }) {
  const design = useOptionDesign(optionId, version);
  const blank = !!design && !design.objects.length && !design.areas.length && !design.racks.length;
  return (
    <div className="thumb-stack">
      {design && !blank && <MapSnapshot design={design} />}
      <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`Signal flow map: ${title}`}>
        {!design && <rect className="th-loading" x="14" y="14" width={W - 28} height={DRAW_H - 28} rx="6" />}
        {blank && <EmptyFrame label="Empty flowmap" />}
        <TitleBlock title={title} sub={sub} sheet={sheet} />
      </svg>
    </div>
  );
}

const surveys = new Map<string, Promise<RoomDesign>>();
onAccountChange(() => (designs.clear(), surveys.clear()));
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
