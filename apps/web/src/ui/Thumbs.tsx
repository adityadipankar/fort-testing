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
/** The preview fills the whole sheet: no caption strip under it. */
const DRAW_H = SHEET_H;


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

/** The retired catalog, fetched once, so map cards of older designs can show their products. */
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
const noChecks = { level: new Map(), ports: null, focus: null };

/** A still of the flowmap exactly as it looks in the editor: areas, cards, rack and cables, scaled to fit. */
function MapSnapshot({ design }: { design: RoomDesign }) {
  const products = useLookup();
  const zoomRef = useRef<CanvasControls | null>(null);
  // The design's own products first; the retired catalog for older designs.
  const lookup = useCallback((id: string) => design.products?.[id] ?? products?.get(id), [products, design.products]);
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
        checks={noChecks}
        zoomRef={zoomRef}
        onZoomChange={noop}
        tool="select"
        select={noop}
        portClick={noop}
        connectPorts={noop}
        moveCableEnd={noop}
        addProduct={noop}
        addPort={noop}
        freeSlot={noop}
        rename={noop}
        onLayout={noop}
      />
    </div>
  );
}

/** A flowmap option as a sheet: a snapshot of its signal flow map. */
export function FlowThumb({ optionId, version, title }: { optionId: string; version: number; title: string }) {
  const design = useOptionDesign(optionId, version);
  const blank = !!design && !design.objects.length && !design.areas.length && !design.racks.length;
  return (
    <div className="thumb-stack">
      {design && !blank && <MapSnapshot design={design} />}
      <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`Signal flow map: ${title}`}>
        {!design && <rect className="th-loading" x="14" y="14" width={W - 28} height={DRAW_H - 28} rx="6" />}
        {blank && <EmptyFrame label="Empty flowmap" />}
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

/** The room's site survey as a sheet: the plan sketch. */
export function SurveyThumb({ roomId, stamp, title }: { roomId: string; stamp: string; title: string }) {
  const design = useRoomSurvey(roomId, stamp);
  const blank = !!design && isBlank(design);
  const plan = useMemo(() => (design && !isBlank(design) ? sketchSvg(design, { width: W, height: DRAW_H }) : ""), [design]);
  return (
    <div className="thumb-stack">
      {plan ? <div className="thumb-plan" dangerouslySetInnerHTML={{ __html: plan }} /> : null}
      <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`Survey preview: ${title}`}>
        {!design && <rect className="th-loading" x="14" y="14" width={W - 28} height={DRAW_H - 28} rx="6" />}
        {blank && <EmptyFrame label="No sketch yet" />}
      </svg>
    </div>
  );
}

/** A project's cover: its latest flowmap or survey sheet, or a blank sheet for a new project. */
export function ProjectCoverThumb({ cover, name }: { cover: ProjectCover | null; name: string }) {
  if (cover?.kind === "flow")
    return <FlowThumb optionId={cover.optionId} version={cover.version} title={`${cover.roomName} · ${cover.optionName}`} />;
  if (cover?.kind === "survey")
    return <SurveyThumb roomId={cover.roomId} stamp={cover.stamp} title={cover.roomName} />;
  return (
    <svg className="thumb-svg" viewBox={`0 0 ${W} ${SHEET_H}`} role="img" aria-label={`New project: ${name}`}>
      <rect className="th-sheet-bg" width={W} height={SHEET_H} />
      <EmptyFrame label="No rooms yet" />
    </svg>
  );
}
