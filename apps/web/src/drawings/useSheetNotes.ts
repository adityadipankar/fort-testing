import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { NOTE_WIDTH, SHEET_SIZES, type PackageDoc, type SheetNote } from "@signal/core";
import { palette } from "@signal/tokens";
import { newId } from "../api";
import { PX_PER_MM } from "../ui/PageView";
import type { SheetTool } from "./useSheetTools";

/*
 * Notes on a package's sheets (Aditya, 2026-12-25): a box of text anywhere on
 * any of them, such as to say what changed. Click with the Note tool and type;
 * drag one to move it, or its side to change its width; double-click to change
 * what it says.
 */

/** A press that moves less than this is a click. */
const HOLD_PX = 4;
/** How near a selected note's side a press takes hold of it. */
const SIDE_PX = 7;
const LEAST = 0.04;
/** From a sheet's edge to its frame, which notes stay inside. */
const FRAME_MM = 7;
/** The title block, which they don't cover. */
const TITLE_MM = 19;
const AZURE = palette.azure[600];

export const NOTES_CSS =
  `.selecting .note{cursor:move;}.selecting .note:hover,.note.on{outline:calc(1.5px / var(--z,1)) solid ${AZURE};}` +
  // The sides of a selected one, to change its width by.
  `.note.on::before,.note.on::after{content:"";position:absolute;top:50%;width:calc(6px / var(--z,1));height:calc(16px / var(--z,1));transform:translate(-50%,-50%);background:${palette.print.white};border:calc(1.5px / var(--z,1)) solid ${AZURE};cursor:ew-resize;}` +
  `.note.on::before{left:0;}.note.on::after{left:100%;}.selecting .note.side{cursor:ew-resize;}` +
  `.note.typed{visibility:hidden;}.noting .page,.noting .page *{cursor:text !important;}` +
  // Its text is there twice: once to give the box its height, and once to type in.
  `.note.typing{outline:calc(1.5px / var(--z,1)) solid ${AZURE};cursor:text;}.note.typing span{visibility:hidden;}.note.typing textarea{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:inherit;border:0;outline:0;background:none;resize:none;overflow:hidden;color:inherit;font:inherit;line-height:inherit;letter-spacing:inherit;white-space:pre-wrap;overflow-wrap:anywhere;}`;

/** A sheet, and where the pointer is on it. */
interface Sheet {
  el: HTMLElement;
  part: string | null;
  page: number;
  widthMm: number;
  heightMm: number;
  /** The frame's pixels to a millimeter of paper. */
  px: number;
  at: (e: { clientX: number; clientY: number }) => { x: number; y: number };
}
interface Drag {
  sheet: Sheet;
  el: HTMLElement;
  note: SheetNote;
  /** Its height on paper. */
  tall: number;
  from: { x: number; y: number };
  side?: "left" | "right";
  to?: SheetNote;
}
interface Typing {
  part: string | null;
  note: SheetNote;
  fresh: boolean;
  box: HTMLElement;
  area: HTMLTextAreaElement;
}

const within = (v: number, least: number, most: number) => Math.max(least, Math.min(v, Math.max(least, most)));

export function useSheetNotes({
  doc,
  on,
  tool,
  onPlaced,
  onNotes,
  onPick,
}: {
  doc: PackageDoc | null;
  on: boolean;
  tool: SheetTool;
  /** A note was put down: back to selecting. */
  onPlaced: () => void;
  /** Change a part's notes, or the cover's (null). */
  onNotes: (part: string | null, change: (notes: SheetNote[]) => SheetNote[]) => void;
  /** One was picked, so nothing else is. */
  onPick: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const heard = useRef<Document | null>(null);
  const drag = useRef<Drag | null>(null);
  const typing = useRef<Typing | null>(null);

  const find = (id: string | null | undefined): { part: string | null; note: SheetNote } | null => {
    if (!doc || !id) return null;
    for (const [part, notes] of [[null, doc.notes] as const, ...doc.parts.map((p) => [p.id, p.notes] as const)]) {
      const note = notes?.find((n) => n.id === id);
      if (note) return { part, note };
    }
    return null;
  };
  const sheetOf = (target: Element | null): Sheet | null => {
    const el = target?.closest?.<HTMLElement>(".page");
    if (!el || !doc) return null;
    const part = el.dataset.block ?? null;
    const { widthMm, heightMm } = SHEET_SIZES[doc.paper];
    // As in useSheetTools: a zoomed page measures itself before or after the zoom, by browser; the pointer is always after.
    const zoom = Number(el.ownerDocument.documentElement.style.zoom) || 1;
    const r = el.getBoundingClientRect();
    const px = PX_PER_MM * zoom;
    const k = (widthMm * px) / r.width;
    const page = [...el.ownerDocument.querySelectorAll<HTMLElement>(".page")].filter((p) => (p.dataset.block ?? null) === part).indexOf(el);
    return { el, part, page, widthMm, heightMm, px, at: (e) => ({ x: (e.clientX - r.left * k) / px, y: (e.clientY - r.top * k) / px }) };
  };
  /** Inside the sheet's frame. */
  const inside = (s: Sheet, x: number, y: number, widthMm: number, tall: number) => ({
    x: within(x, FRAME_MM, s.widthMm - FRAME_MM - widthMm) / s.widthMm,
    y: within(y, FRAME_MM, s.heightMm - FRAME_MM - TITLE_MM - tall) / s.heightMm,
  });
  const tallOf = (s: Sheet, el: HTMLElement) => (el.getBoundingClientRect().height / s.el.getBoundingClientRect().height) * s.heightMm;
  const place = (el: HTMLElement, n: SheetNote) => Object.assign(el.style, { left: `${n.x * 100}%`, top: `${n.y * 100}%`, width: `${n.width * 100}%` });
  const sideAt = (s: Sheet, el: HTMLElement, note: SheetNote, e: PointerEvent): Drag["side"] => {
    if (!el.classList.contains("on")) return undefined;
    const across = (s.at(e).x - note.x * s.widthMm) * s.px;
    return Math.abs(across) <= SIDE_PX ? "left" : Math.abs(across - note.width * s.widthMm * s.px) <= SIDE_PX ? "right" : undefined;
  };

  /** Keep what was typed. A note left empty goes. */
  const endTyping = (pick = false) => {
    const t = typing.current;
    if (!t) return;
    typing.current = null;
    const text = t.area.value.trim();
    const s = sheetOf(t.box);
    const note = { ...t.note, text, ...(s ? inside(s, t.note.x * s.widthMm, t.note.y * s.heightMm, t.note.width * s.widthMm, tallOf(s, t.box)) : {}) };
    // Drawn before the box it was typed in goes.
    flushSync(() => {
      if (!text) !t.fresh && onNotes(t.part, (notes) => notes.filter((n) => n.id !== note.id));
      else if (t.fresh) onNotes(t.part, (notes) => [...notes, note]);
      else if (text !== t.note.text) onNotes(t.part, (notes) => notes.map((n) => (n.id === note.id ? note : n)));
      setPicked(pick && text ? note.id : null);
    });
    t.box.remove();
    frame.current?.contentDocument?.querySelectorAll(".note.typed").forEach((el) => el.classList.remove("typed"));
  };
  const type = (s: Sheet, note: SheetNote, fresh: boolean) => {
    endTyping();
    const d = s.el.ownerDocument;
    const box = d.createElement("div");
    box.className = "note typing";
    box.dataset.keep = "1";
    place(box, note);
    const [span, area] = [d.createElement("span"), d.createElement("textarea")];
    area.value = note.text;
    area.placeholder = "Type a note";
    area.maxLength = 4000;
    area.setAttribute("aria-label", "Note");
    // A last line that is empty still takes its height.
    const fit = () => (span.textContent = `${area.value || area.placeholder}\u200b`);
    fit();
    area.addEventListener("input", fit);
    area.addEventListener("blur", () => typing.current?.area === area && act.current.endTyping());
    box.append(span, area);
    s.el.append(box);
    typing.current = { part: s.part, note, fresh, box, area };
    onPick();
    setPicked(null);
    mark();
    frame.current?.contentWindow?.focus();
    area.focus({ preventScroll: true });
    area.select();
  };

  const act = useRef({ endTyping, down: (_: PointerEvent): "mine" | "typing" | null => null, move: (_: PointerEvent) => {}, up: (_: boolean) => {}, dbl: (_: MouseEvent): boolean => false, onKey: (_: KeyboardEvent): boolean => false });
  act.current = {
    endTyping,
    down: (e) => {
      const t = e.target as Element;
      if (typing.current) {
        if (typing.current.box.contains(t)) return "typing";
        endTyping();
        // The press only ends the typing, as long as the tool hasn't been taken up again.
        if (tool !== "note") return "mine";
      }
      if (!on || e.button !== 0) return null;
      const s = sheetOf(t);
      const el = t.closest?.<HTMLElement>(".note");
      const was = find(el?.dataset.note);
      if (tool === "note") {
        if (!s) return "mine";
        if (was) type(s, was.note, false);
        else {
          const p = s.at(e);
          type(s, { id: newId("nt"), page: s.page, width: NOTE_WIDTH, text: "", ...inside(s, p.x, p.y, NOTE_WIDTH * s.widthMm, 0) }, true);
        }
        onPlaced();
        return "mine";
      }
      if (tool !== "select" || !s || !el || !was) return picked && setPicked(null), null;
      drag.current = { sheet: s, el, note: was.note, tall: tallOf(s, el), from: s.at(e), side: sideAt(s, el, was.note, e) };
      onPick();
      setPicked(was.note.id);
      el.setPointerCapture(e.pointerId);
      return "mine";
    },
    move: (e) => {
      const d = drag.current;
      if (!d) {
        const el = (e.target as Element).closest?.<HTMLElement>(".note.on");
        const [s, was] = [el ? sheetOf(el) : null, find(el?.dataset.note)];
        if (el && s && was) el.classList.toggle("side", !!sideAt(s, el, was.note, e));
        return;
      }
      const { sheet: s, note } = d;
      const p = s.at(e);
      const [dx, dy] = [p.x - d.from.x, p.y - d.from.y];
      if (!d.to && Math.hypot(dx, dy) * s.px < HOLD_PX) return;
      const [left, wide] = [note.x * s.widthMm, note.width * s.widthMm];
      const least = LEAST * s.widthMm;
      if (d.side === "right") d.to = { ...note, width: within(wide + dx, least, s.widthMm - FRAME_MM - left) / s.widthMm };
      else if (d.side === "left") {
        const x = Math.max(FRAME_MM, Math.min(left + dx, left + wide - least));
        d.to = { ...note, x: x / s.widthMm, width: (left + wide - x) / s.widthMm };
      } else d.to = { ...note, ...inside(s, left + dx, note.y * s.heightMm + dy, wide, d.tall) };
      place(d.el, d.to);
    },
    up: (keep) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.to) return;
      const to = { ...d.to, page: d.sheet.page };
      if (keep) flushSync(() => onNotes(d.sheet.part, (notes) => notes.map((n) => (n.id === to.id ? to : n))));
      else place(d.el, d.note);
    },
    dbl: (e) => {
      const el = (e.target as Element).closest?.<HTMLElement>(".note");
      if (!el) return false;
      const [s, was] = [sheetOf(el), find(el.dataset.note)];
      if (on && tool === "select" && s && was) type(s, was.note, false);
      return true;
    },
    onKey: (e) => {
      const t = typing.current;
      if (t && e.target === t.area) {
        if (e.key !== "Escape" && !(e.key === "Enter" && (e.metaKey || e.ctrlKey))) return false;
        endTyping(true);
        e.preventDefault();
        return true;
      }
      if (!on || !picked || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
      const was = find(picked);
      if (!was) return false;
      if (e.key === "Escape") {
        if (drag.current) act.current.up(false);
        else setPicked(null);
      } else if (e.metaKey || e.ctrlKey || e.altKey) return false;
      else if (e.key === "Delete" || e.key === "Backspace") {
        setPicked(null);
        onNotes(was.part, (notes) => notes.filter((n) => n.id !== was.note.id));
      } else if (e.key === "Enter") {
        const el = frame.current?.contentDocument?.querySelector<HTMLElement>(`.note[data-note="${CSS.escape(picked)}"]`);
        const s = el && sheetOf(el);
        if (!s) return false;
        type(s, was.note, false);
      } else return false;
      e.preventDefault();
      return true;
    },
  };

  const now = useRef({ picked, on, tool });
  now.current = { picked, on, tool };
  const mark = useCallback(() => {
    const d = frame.current?.contentDocument;
    if (!d) return;
    const { picked, on, tool } = now.current;
    d.documentElement.style.setProperty("--z", d.documentElement.style.zoom || "1");
    d.body.classList.toggle("noting", on && tool === "note");
    for (const el of d.querySelectorAll<HTMLElement>(".note[data-note]")) {
      el.classList.toggle("on", on && el.dataset.note === picked);
      el.classList.toggle("typed", el.dataset.note === typing.current?.note.id);
    }
  }, []);
  useEffect(mark, [mark, picked, on, tool]);
  useEffect(() => {
    if (on) return;
    act.current.endTyping();
    setPicked(null);
  }, [on]);

  const onDraw = useCallback(
    (el: HTMLIFrameElement) => {
      const d = el.contentDocument;
      if (d && heard.current !== d) {
        frame.current = el;
        heard.current = d;
        // Ahead of the other tools, since notes are on top of everything.
        d.addEventListener(
          "pointerdown",
          (e) => {
            const whose = act.current.down(e);
            if (!whose) return;
            e.stopImmediatePropagation();
            if (whose === "typing") return;
            e.preventDefault();
            if (!typing.current) el.contentWindow?.focus();
          },
          true,
        );
        // A press that went to a note doesn't also move the focus.
        d.addEventListener("mousedown", (e) => typing.current && !typing.current.box.contains(e.target as Node) && e.preventDefault(), true);
        d.addEventListener("pointermove", (e) => (act.current.move(e), drag.current && e.stopImmediatePropagation()), true);
        d.addEventListener("pointerup", () => act.current.up(true), true);
        d.addEventListener("pointercancel", () => act.current.up(false), true);
        d.addEventListener("dblclick", (e) => (typing.current?.box.contains(e.target as Node) || act.current.dbl(e)) && e.stopImmediatePropagation(), true);
        d.addEventListener("keydown", (e) => (act.current.onKey(e) || e.target === typing.current?.area) && e.stopImmediatePropagation(), true);
      }
      mark();
    },
    [mark],
  );

  return { onKey: (e: KeyboardEvent) => act.current.onKey(e), onDraw };
}
