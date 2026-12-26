import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { dimOn, planOfPart, SHEET_SIZES, type PackageContent, type PackagePart, type SheetDim, type SheetDimEnd } from "@signal/core";
import { dimsSvg, elevationFrame, elevationLayout, planDims, wallDims, type DimSheet, type Pt } from "@signal/report";
import { colors, palette } from "@signal/tokens";
import { PX_PER_MM } from "../ui/PageView";
import { toast } from "../ui/Toast";
import { dimEnd, placeDim, type Snapped } from "./dimSnap";
import type { usePlanPlacing } from "./usePlanPlacing";
import type { useWallPlacing } from "./useWallPlacing";

/*
 * The package's toolbar (Aditya, 2026-12-24): Select and a dimension tool, for
 * its floor plans and wall elevations. A dimension takes three clicks, as in
 * CAD: its two points, then where its line goes. Things are deleted by picking
 * them and pressing Delete, so there is no eraser.
 */

export type SheetTool = "select" | "dim" | "note" | "fill" | "room" | "door" | "window" | "gap" | "auto";
/** The tools that draw a room on a sheet, or on its walls: their presses are theirs (useSheetRooms, useSheetOpenings). */
export const DRAW_TOOLS: ReadonlySet<SheetTool> = new Set<SheetTool>(["room", "door", "window", "gap", "auto"]);
/** A press that moves less than this is a click. */
const HOLD_PX = 4;
const AZURE = palette.azure[600];

/** How far apart the dots of a sheet's grid are, on paper. */
export const DOTS_MM = 10;
export const TOOLS_CSS =
  // The dot grid: over the drawings, but darkening nothing that is drawn already.
  // A plan's space above the title block has them too while it waits for the legend.
  `.dots .fig:not(.text)::after{inset:0;}.dots .frame:has(>.fig.full):not(:has(>.legend))::before{inset:0 0 19mm;}.dots .frame:has(>.fig.full):not(:has(>.legend))>.fig::after{display:none;}` +
  `.dots .fig:not(.text)::after,.dots .frame:has(>.fig.full):not(:has(>.legend))::before{content:"";position:absolute;z-index:1;pointer-events:none;mix-blend-mode:multiply;background:radial-gradient(${colors("light")["site-dot"]} 0.6mm,transparent 0.7mm) 0 0/${DOTS_MM}mm ${DOTS_MM}mm;}` +
  `.selecting .sh-dim{cursor:move;}.selecting .sh-dim:hover :is(.sh-line),.sh-dim.on .sh-line,.sh-ghost .sh-line{stroke:${AZURE};}.sh-dim.on text,.sh-ghost text{fill:${AZURE};}` +
  // Every dimension has a box: hovering anywhere inside it shows the box, and a click inside picks it, as in Figma (Aditya, 2026-12-25).
  `.sh-hit{stroke-width:12px;vector-effect:non-scaling-stroke;}.sh-box{fill:transparent;stroke:none;}.selecting .sh-dim:hover .sh-box{stroke:${AZURE};stroke-width:1.5;vector-effect:non-scaling-stroke;}` +
  `.sh-dim.lifted{visibility:hidden;}.sh-ghost{pointer-events:none;}.sh-ghost :is(.sh-spot,.sh-along){fill:none;stroke:${AZURE};}.sh-ghost .sh-spot.exact{fill:${AZURE};}` +
  `.dimming .fig>svg,.dimming .fig>svg *,.drawing .fig>svg,.drawing .fig>svg *{cursor:crosshair !important;}`;

/** A sheet dimensions can be put on. */
interface Sheet {
  part: PackagePart;
  /** Its place among the part's sheets. */
  page: number;
  svg: SVGSVGElement;
  dims: DimSheet;
  /** From the frame's window to the paper, and its pixels to a millimeter of it. */
  at: (e: { clientX: number; clientY: number }) => Pt;
  px: number;
}
/** Which wall a dimension put on a sheet is of, or which of a room's plans. */
const placeOf = ({ wall, on }: DimSheet): Pick<SheetDim, "wall" | "on"> => ({ ...(wall ? { wall } : {}), ...(on ? { on } : {}) });
interface Draft {
  part: string;
  page: number;
  a: SheetDimEnd;
  b?: SheetDimEnd;
}
interface Drag {
  part: string;
  page: number;
  i: number;
  from: Pt;
  off?: number;
}
export interface PickedDim {
  part: string;
  i: number;
}

export function useSheetTools({
  content,
  on,
  placing,
  hanging,
  onDims,
  onPickSheet,
  drawing = false,
  fillable = false,
}: {
  content: PackageContent | null;
  /** Whether a picture is being traced (Aditya, 2026-12-25): then its drawing tools, Wall first, can be taken up. */
  drawing?: boolean;
  /** Whether there is a floor plan to fill areas of. */
  fillable?: boolean;
  /** Off while something else has the sheets: a crop, a floor plan being added, an issue. */
  on: boolean;
  placing: ReturnType<typeof usePlanPlacing>;
  hanging: ReturnType<typeof useWallPlacing>;
  onDims: (part: string, change: (dims: SheetDim[]) => SheetDim[]) => void;
  onPickSheet: (part: string) => void;
}) {
  const [picked, setTool] = useState<SheetTool>("select");
  const tool = on ? picked : "select";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dim, setDim] = useState<PickedDim | null>(null);
  /** Where a dimension's point is about to land on a plan, for the zoomed-in view (Aditya, 2026-12-25). */
  const [peek, setPeekState] = useState<{ part: string; at: Pt; lines: Pt[][] } | null>(null);
  const setPeek = (next: typeof peek) => setPeekState((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  const drag = useRef<Drag | null>(null);
  const press = useRef<{ x: number; y: number; first: boolean } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);

  const partOf = (id: string | undefined) => content?.doc.parts.find((p) => p.id === id);
  const dimsOf = (p: PackagePart | undefined) => (p && content && (planOfPart(content.doc, p) ?? p).dims) || [];
  const sheetAt = (id: string, page: number): Sheet | null => {
    const part = partOf(id);
    const el = [...(frame.current?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])].filter((p) => p.dataset.block === id)[page];
    const svg = el?.querySelector<SVGSVGElement>(".fig > svg");
    if (!content || !part || !el || !svg) return null;
    const { paper, unit } = content.doc;
    let dims: DimSheet;
    let wide: number;
    if (part.kind === "floor" || part.kind === "page" || part.kind === "ceiling") {
      const s = placing.sheetOf(id);
      if (!s) return null;
      [dims, wide] = [planDims(s.plan, s.frame, s.devices?.placed ?? [], s.layer, s.space.width), s.space.width];
    } else if (part.kind === "elevations") {
      const wall = hanging.partOf(id)?.walls[page];
      if (!wall) return null;
      const { opts } = elevationLayout(wall, unit, { paper });
      [dims, wide] = [wallDims(wall, elevationFrame(wall, opts)), opts.width];
    } else return null;
    // Browsers differ on whether what is in a zoomed page measures itself before or after the zoom; the pointer is always after.
    const zoom = Number(el.ownerDocument.documentElement.style.zoom) || 1;
    const k = (SHEET_SIZES[paper].widthMm * PX_PER_MM * zoom) / el.getBoundingClientRect().width;
    const r = svg.getBoundingClientRect();
    const px = (r.width * k) / wide;
    return { part, page, svg, dims, px, at: (e) => ({ x: (e.clientX - r.left * k) / px, y: (e.clientY - r.top * k) / px }) };
  };
  const sheetUnder = (e: PointerEvent): Sheet | null => {
    const el = (e.target as Element).closest?.<HTMLElement>(".page");
    const id = el?.dataset.block;
    if (!el || !id || !el.querySelector(".fig > svg")?.contains(e.target as Element)) return null;
    return sheetAt(id, [...el.ownerDocument.querySelectorAll<HTMLElement>(".page")].filter((p) => p.dataset.block === id).indexOf(el));
  };

  const clearGhost = () => {
    frame.current?.contentDocument?.querySelectorAll(".sh-ghost").forEach((g) => g.remove());
    setPeek(null);
  };
  const ghost = (s: Sheet, inner: string) => {
    clearGhost();
    const g = s.svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "sh-ghost");
    g.innerHTML = inner;
    s.svg.append(g);
  };
  const unit = content?.doc.unit ?? "mm";
  /** What a point has hold of: a filled dot on a corner or a device, an open one anywhere else. */
  const spot = (s: Sheet, p: Pt, exact: boolean) => `<circle class="sh-spot${exact ? " exact" : ""}" cx="${p.x}" cy="${p.y}" r="${3.5 / s.px}" stroke-width="${1.5 / s.px}"/>`;

  const stop = () => {
    setDraft(null);
    press.current = null;
    clearGhost();
  };
  const choose = (t: SheetTool) => {
    stop();
    setDim(null);
    if (t !== "select") {
      placing.setDevice(null);
      hanging.setDevice(null);
    }
    setTool(t);
  };
  const remove = (part: string, i: number) => {
    const was = dimsOf(partOf(part))[i];
    if (!was) return;
    onDims(part, (dims) => dims.filter((_, k) => k !== i));
    setDim(null);
    toast("Dimension deleted.", { label: "Undo", run: () => act.current.restore(part, was) });
  };
  const endDrag = (drop: boolean) => {
    const d = drag.current;
    drag.current = null;
    // Drawn again before the one that was dragged goes.
    if (d && drop && d.off !== undefined) flushSync(() => onDims(d.part, (dims) => dims.map((x, i) => (i === d.i ? { ...x, off: d.off! } : x))));
    clearGhost();
    lifted(d, false);
  };
  const lifted = (d: PickedDim | null, yes: boolean) => d && els(d).forEach((g) => g.classList.toggle("lifted", yes));
  const els = (d: PickedDim) => [...(frame.current?.contentDocument?.querySelectorAll<SVGGElement>(".sh-dim") ?? [])].filter((g) => g.dataset.dim === String(d.i) && !g.closest(".sh-ghost") && g.closest<HTMLElement>(".page")?.dataset.block === d.part);

  /** The dimension its two points have so far, with its line where the pointer is. */
  const drafted = (s: Sheet, d: Draft, p: Pt, free: boolean): SheetDim | null => {
    if (!d.b) return null;
    const placed = placeDim(s.dims, d.a, d.b, p, free ? [] : dimsOf(s.part).filter((x) => dimOn(x, s.dims)));
    return placed && { a: d.a, b: d.b, ...placed, ...placeOf(s.dims) };
  };
  const snapped = (s: Sheet, e: PointerEvent, from?: SheetDimEnd): Snapped => dimEnd(s.dims, s.at(e), s.px, { from, free: e.metaKey || e.ctrlKey, straight: e.shiftKey });

  const act = useRef({ down: (_: PointerEvent): boolean => false, move: (_: PointerEvent) => {}, up: (_: PointerEvent | null) => {}, onKey: (_: KeyboardEvent): boolean => false, restore: (_p: string, _d: SheetDim) => {}, tool });
  act.current = {
    tool,
    restore: (part, d) => onDims(part, (dims) => [...dims, d]),
    /** Whether the press was for a tool, and not for what is under it. */
    down: (e) => {
      // Notes, colors, rooms and openings have presses of their own (useSheetNotes, useSheetFills, useSheetRooms, useSheetOpenings).
      if (!on || e.button !== 0 || tool === "note" || tool === "fill" || DRAW_TOOLS.has(tool)) return false;
      const t = e.target as Element;
      const g = t.closest?.<SVGGElement>(".sh-dim");
      const i = Number(g?.dataset.dim);
      const s = sheetUnder(e);
      if (tool === "select") {
        if (!g || !s) return setDim(null), false;
        placing.setDevice(null);
        hanging.setDevice(null);
        onPickSheet(s.part.id);
        setDim({ part: s.part.id, i });
        drag.current = { part: s.part.id, page: s.page, i, from: s.at(e) };
        s.svg.setPointerCapture(e.pointerId);
        return true;
      }
      if (!s) return true;
      const p = s.at(e);
      if (draft && (draft.part !== s.part.id || draft.page !== s.page)) stop();
      else if (draft?.b) {
        const made = drafted(s, draft, p, e.metaKey || e.ctrlKey);
        if (made) flushSync(() => onDims(s.part.id, (dims) => [...dims, made]));
        stop();
        return true;
      } else if (draft) {
        press.current = { x: e.clientX, y: e.clientY, first: false };
        return true;
      }
      onPickSheet(s.part.id);
      press.current = { x: e.clientX, y: e.clientY, first: true };
      setDraft({ part: s.part.id, page: s.page, a: snapped(s, e).end });
      return true;
    },
    move: (e) => {
      const d = drag.current;
      if (d) {
        const s = sheetAt(d.part, d.page);
        const was = dimsOf(s?.part)[d.i];
        if (!s || !was) return;
        const p = s.at(e);
        if (d.off === undefined && Math.hypot(p.x - d.from.x, p.y - d.from.y) * s.px < HOLD_PX) return;
        const to = placeDim(s.dims, was.a, was.b, p, e.metaKey || e.ctrlKey ? [] : dimsOf(s.part).filter((x, i) => i !== d.i && dimOn(x, s.dims)), was);
        if (!to) return;
        d.off = to.off;
        lifted(d, true);
        return ghost(s, dimsSvg([{ ...was, off: to.off }], s.dims, unit));
      }
      if (tool !== "dim") return;
      const s = draft ? sheetAt(draft.part, draft.page) : sheetUnder(e);
      if (!s) return clearGhost();
      if (draft?.b) {
        const made = drafted(s, draft, s.at(e), e.metaKey || e.ctrlKey);
        return made ? ghost(s, dimsSvg([made], s.dims, unit)) : clearGhost();
      }
      const to = snapped(s, e, draft?.a);
      const from = draft && s.dims.spot(draft.a);
      const wall = placeOf(s.dims);
      ghost(s, (from ? spot(s, from, true) + dimsSvg([{ a: draft!.a, b: to.end, off: 0, ...wall }], s.dims, unit) : "") + spot(s, to.at, to.exact));
      // On a plan, `free` gives the place in the plan's own units, which the zoomed-in view works in.
      if (s.part.kind !== "elevations") {
        const at = s.dims.free(to.at);
        setPeek({ part: s.part.id, at: { x: at.x, y: at.y }, lines: from ? [[{ x: s.dims.free(from).x, y: s.dims.free(from).y }, { x: at.x, y: at.y }]] : [] });
      }
    },
    up: (e) => {
      if (drag.current) return endDrag(!!e);
      const p = press.current;
      press.current = null;
      if (!e || !p || !draft || draft.b) return;
      // Dragged from one point to the other, or a second click.
      if (p.first && Math.hypot(e.clientX - p.x, e.clientY - p.y) < HOLD_PX * 2) return;
      const s = sheetAt(draft.part, draft.page);
      const a = s?.dims.spot(draft.a);
      if (!s || !a) return stop();
      const to = snapped(s, e, draft.a);
      if (Math.hypot(to.at.x - a.x, to.at.y - a.y) * s.px < HOLD_PX) return;
      setDraft({ ...draft, b: to.end });
    },
    onKey: (e) => {
      if (!on || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
      const key = e.key.toLowerCase();
      if (key === "escape") {
        if (drag.current) endDrag(false);
        else if (draft) stop();
        else if (dim) setDim(null);
        else if (tool !== "select") choose("select");
        else return false;
      } else if (e.metaKey || e.ctrlKey || e.altKey) return false;
      else if (dim && (key === "delete" || key === "backspace")) remove(dim.part, dim.i);
      else if (key === "v") choose("select");
      else if (key === "d") choose("dim");
      else if (key === "f" && fillable) choose("fill");
      else if (key === "w" && drawing) choose("room");
      else if (key === "t" && content?.notes) choose("note");
      else return false;
      e.preventDefault();
      return true;
    },
  };

  const now = useRef({ dim, tool, on });
  now.current = { dim, tool, on };
  const mark = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    const { dim, tool, on } = now.current;
    for (const [name, is] of [["selecting", on && tool === "select"], ["dimming", tool === "dim"], ["drawing", tool === "fill" || DRAW_TOOLS.has(tool)]] as const) d.body.classList.toggle(name, is);
    for (const g of d.querySelectorAll<SVGGElement>(".sh-dim")) {
      g.classList.toggle("on", !!dim && g.dataset.dim === String(dim.i) && g.closest<HTMLElement>(".page")?.dataset.block === dim.part);
      if (!g.querySelector(".sh-box") && !g.closest(".sh-ghost")) {
        const r = g.getBBox();
        const box = d.createElementNS("http://www.w3.org/2000/svg", "rect");
        box.setAttribute("class", "sh-box");
        for (const [k, v] of Object.entries({ x: r.x - 0.5, y: r.y - 0.5, width: r.width + 1, height: r.height + 1 })) box.setAttribute(k, String(v));
        g.prepend(box);
      }
    }
  }, []);
  useEffect(mark, [mark, dim, tool, on]);
  // What was begun ends with its tool.
  useEffect(() => {
    if (on) return;
    setDraft(null);
    setDim(null);
    setTool("select");
    frame.current?.contentDocument?.querySelectorAll(".sh-ghost").forEach((g) => g.remove());
  }, [on]);

  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      const d = el.contentDocument;
      if (d && heard.current !== d) {
        frame.current = el;
        heard.current = d;
        // Ahead of what moves devices and plans: with a tool in hand, a press is the tool's.
        let mine = false;
        d.addEventListener(
          "pointerdown",
          (e) => {
            mine = act.current.down(e);
            if (!mine) return;
            e.preventDefault();
            el.contentWindow?.focus();
            e.stopImmediatePropagation();
          },
          true,
        );
        d.addEventListener("pointermove", (e) => act.current.move(e), true);
        d.addEventListener("pointerup", (e) => act.current.up(e), true);
        d.addEventListener("pointercancel", () => act.current.up(null), true);
        d.addEventListener("dblclick", (e) => (mine || act.current.tool !== "select") && e.stopImmediatePropagation(), true);
        d.addEventListener("keydown", (e) => act.current.onKey(e) && e.stopImmediatePropagation(), true);
        d.addEventListener("pointerleave", clearGhost);
      }
      mark();
    },
    [mark],
  );

  const hint = tool === "note" ? "Click where the note goes" : tool !== "dim" ? "" : !draft ? "Click the first point" : !draft.b ? "Click the second point" : "Click where the line goes";
  useEffect(() => {
    if (tool !== "dim") setPeek(null);
  }, [tool]);
  return { tool, choose, unpick: () => setDim(null), hint, peek, onKey: (e: KeyboardEvent) => act.current.onKey(e), onDraw };
}
