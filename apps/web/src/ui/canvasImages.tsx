import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isCanvasImageType, resizeBox, type CanvasImage, type ImageBox, type ImageCorner, type Point } from "@signal/core";
import { space } from "@signal/tokens";
import { api, newId } from "../api";

/**
 * Pictures dropped or pasted on the sketch or the flowmap. The file goes
 * straight to private storage with a signed form (like a floor plan), the
 * design keeps its key and box, and the canvas shows it through a short-lived
 * signed link (or the copy in memory, in the tab that uploaded it).
 */

export type ImageHost = "rooms" | "options";

/** The picture files in a drop or a paste. */
export function imageFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((f) => isCanvasImageType(f.type));
}

/** Whether a drag carries files (its types say so before the drop). */
export const dragHasFiles = (data: DataTransfer | null) => !!data && [...data.types].includes("Files");

function naturalSize(blob: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => (URL.revokeObjectURL(url), resolve({ w: img.naturalWidth, h: img.naturalHeight }));
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error("That picture couldn't be opened.")));
    img.src = url;
  });
}

/** Pictures uploaded in this tab, shown from memory until the design is saved and a signed link exists. */
const local = new Map<string, string>();

/** Upload one picture; returns what the design keeps. */
export async function uploadCanvasImage(on: ImageHost, id: string, file: File): Promise<{ key: string; name: string; widthPx: number; heightPx: number }> {
  if (!isCanvasImageType(file.type)) throw new Error("Drop a PNG, JPG or WebP picture.");
  const { w, h } = await naturalSize(file);
  const form = await api.imageUpload(on, id, file.type);
  if (file.size > form.maxBytes) throw new Error(`Pictures can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB. Try a smaller one.`);
  const data = new FormData();
  for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
  data.append("file", file);
  const res = await fetch(form.url, { method: "POST", body: data });
  if (!res.ok) throw new Error("The upload failed. Try again.");
  local.set(form.key, URL.createObjectURL(file));
  return { key: form.key, name: file.name.slice(0, 200), widthPx: w, heightPx: h };
}

/** Links for a canvas's pictures: from memory, else signed (asked again when one fails to load). */
export function useImageUrls(on: ImageHost, id: string, keys: string[], /** Where a link comes from, when not from the design as it is now. */ link: (key: string) => Promise<{ url: string }> = (key) => api.imageUrl(on, id, key)) {
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());
  const want = keys.join("|");
  useEffect(() => {
    let live = true;
    for (const key of keys) {
      const mine = local.get(key);
      if (mine) {
        if (urls[key] !== mine) setUrls((u) => ({ ...u, [key]: mine }));
        continue;
      }
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      // The saved design may not name the picture yet (autosave is a moment behind): try again shortly.
      const ask = (tries: number) =>
        link(key).then(
          (r) => live && setUrls((u) => ({ ...u, [key]: r.url })),
          () => (live && tries > 0 ? setTimeout(() => ask(tries - 1), 1500) : live && setUrls((u) => ({ ...u, [key]: null }))),
        );
      void ask(3);
    }
    return () => {
      live = false;
    };
  }, [on, id, want]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = (key: string) => {
    if (local.has(key)) return;
    asked.current.delete(key);
    setUrls((u) => {
      const { [key]: _gone, ...rest } = u;
      return rest;
    });
  };
  return { urls, refresh };
}

/** Screen px of a picture's corner handles, and the smallest side it can be resized to. */
const HANDLE_PX = space[4];
const MIN_SIDE_PX = space[8];
const CORNERS: ImageCorner[] = ["nw", "ne", "sw", "se"];

/** Stands for the copy while it is dragged; it gets its own id when it lands. */
const COPY_ID = "copy";

interface Drag {
  id: string;
  mode: "move" | ImageCorner;
  start: Point;
  base: ImageBox;
  box: ImageBox;
  moved: boolean;
  /** ⌥/Alt held while moving: a copy is dragged and the original stays. */
  copy: boolean;
}

/**
 * The pictures of one canvas, as SVG: `frame` takes canvas units to this
 * layer's coordinates (the sketch's screen px, or the flowmap's map px), and
 * `zoom` takes those to screen px. Drawn first, so areas and devices sit on
 * top. A picture is picked by clicking it (with the select tool), moved by
 * dragging (⌥/Alt: a copy), resized from its corners (proportions kept; Shift
 * for free; ⌥/Alt from the centre) and deleted with Delete or Backspace; each
 * change is one undo step, and Escape cancels a drag.
 */
export function ImageLayer(p: {
  images: CanvasImage[];
  frame: { tx: number; ty: number; scale: number };
  zoom: number;
  urls: Record<string, string | null>;
  interactive: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (images: CanvasImage[]) => void;
  onUrlError: (key: string) => void;
  /** Where to draw the selected picture's frame and handles: a layer above everything else, so they can always be grabbed. */
  controlsIn?: Element | null;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef(p);
  live.current = p;
  const dragRef = useRef(drag);
  dragRef.current = drag;

  useEffect(() => {
    if (!drag) return;
    let last = drag.start;
    const move = (e: Pick<PointerEvent, "clientX" | "clientY" | "shiftKey" | "altKey">) => {
      const d = dragRef.current;
      if (!d) return;
      last = { x: e.clientX, y: e.clientY };
      const k = 1 / (live.current.frame.scale * live.current.zoom);
      const delta = { x: (e.clientX - d.start.x) * k, y: (e.clientY - d.start.y) * k };
      const box =
        d.mode === "move" ? { ...d.base, x: d.base.x + delta.x, y: d.base.y + delta.y } : resizeBox(d.base, d.mode, delta, e.shiftKey, MIN_SIDE_PX * k, e.altKey);
      setDrag({ ...d, box, copy: d.mode === "move" && e.altKey, moved: d.moved || Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) > 2 });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d?.moved) return;
      const from = d.copy && live.current.images.find((im) => im.id === d.id);
      if (from) {
        const id = newId("im");
        live.current.onChange([...live.current.images, { ...from, ...d.box, id }]);
        live.current.onSelect(id);
      } else live.current.onChange(live.current.images.map((im) => (im.id === d.id ? { ...im, ...d.box } : im)));
    };
    // Pressing or letting go of a modifier shows at once; Escape puts the picture back.
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setDrag(null);
      } else if (e.key === "Alt" || e.key === "Shift") move({ clientX: last.x, clientY: last.y, shiftKey: e.shiftKey, altKey: e.altKey });
    };
    window.addEventListener("keydown", keys, true);
    window.addEventListener("keyup", keys, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("keyup", keys, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [drag !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // A selected picture: Delete removes it, Escape or a click anywhere else lets go of it.
  useEffect(() => {
    if (!p.selectedId) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "Escape") return live.current.onSelect(null);
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = live.current.selectedId;
      live.current.onSelect(null);
      live.current.onChange(live.current.images.filter((im) => im.id !== id));
    };
    const down = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(`[data-canvas-image="${CSS.escape(live.current.selectedId ?? "")}"]`)) live.current.onSelect(null);
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", down, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", down, true);
    };
  }, [p.selectedId]);

  const start = (im: CanvasImage, mode: Drag["mode"]) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    p.onSelect(im.id);
    const base = { x: im.x, y: im.y, w: im.w, h: im.h };
    setDrag({ id: im.id, mode, start: { x: e.clientX, y: e.clientY }, base, box: base, moved: false, copy: false });
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  // Keeps the browser's own drag away. Not on pointerdown: that would drop the mousedown which open menus close on.
  const hold = (e: React.MouseEvent) => (e.stopPropagation(), e.preventDefault());
  const controls = (node: ReactNode) => (p.controlsIn ? createPortal(<g data-canvas-image={p.selectedId ?? ""}>{node}</g>, p.controlsIn) : node);
  const copied = drag?.copy && drag.moved ? p.images.find((im) => im.id === drag.id) : undefined;
  const to = (x: number, y: number) => ({ x: x * p.frame.scale + p.frame.tx, y: y * p.frame.scale + p.frame.ty });

  return (
    <g className={`canvas-images${p.interactive ? " interactive" : ""}`}>
      {(copied ? [...p.images, { ...copied, id: COPY_ID }] : p.images).map((im) => {
        const b = drag && im.id === (drag.copy ? COPY_ID : drag.id) ? drag.box : im;
        const tl = to(b.x, b.y);
        const w = b.w * p.frame.scale;
        const h = b.h * p.frame.scale;
        const url = p.urls[im.key];
        const sel = p.selectedId === im.id;
        const hs = HANDLE_PX / p.zoom;
        return (
          <g key={im.id} data-canvas-image={im.id} className={`canvas-image${sel ? " sel" : ""}`}>
            <rect x={tl.x} y={tl.y} width={w} height={h} className="canvas-image-sheet" vectorEffect="non-scaling-stroke" />
            {url && <image href={url} x={tl.x} y={tl.y} width={w} height={h} preserveAspectRatio="none" onError={() => p.onUrlError(im.key)} />}
            {p.interactive && (
              <rect
                x={tl.x}
                y={tl.y}
                width={w}
                height={h}
                className="canvas-image-hit"
                onPointerDown={start(im, "move")}
                onMouseDown={hold}
                onClick={stop}
              >
                <title>{im.name || "Picture"}</title>
              </rect>
            )}
            {sel && controls(
              <g>
                <rect x={tl.x} y={tl.y} width={w} height={h} className="canvas-image-frame" vectorEffect="non-scaling-stroke" />
                {p.interactive &&
              CORNERS.map((c) => {
                const cx = c.endsWith("w") ? tl.x : tl.x + w;
                const cy = c.startsWith("n") ? tl.y : tl.y + h;
                return (
                  <rect
                    key={c}
                    x={cx - hs / 2}
                    y={cy - hs / 2}
                    width={hs}
                    height={hs}
                    className={`canvas-image-handle ${c === "nw" || c === "se" ? "nwse" : "nesw"}`}
                    vectorEffect="non-scaling-stroke"
                    onPointerDown={start(im, c)}
                    onMouseDown={hold}
                    onClick={stop}
                  />
                );
              })}
              </g>,
            )}
          </g>
        );
      })}
    </g>
  );
}

/** A dropped picture shows at its own size on screen, its longest side at most this; several dropped at once step down and right. */
export const DROP_MAX_PX = space[12] * 6;
export const DROP_STEP_PX = space[7];

/**
 * After a drop on a sketch with no floor plan: is the picture the plan, or a
 * picture on it? Small, beside the drop; Escape or a click elsewhere cancels.
 */
export function DropChoice({ at, onPlan, onImage, onCancel }: { at: Point; onPlan: () => void; onImage: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onCancel();
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", down, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", down, true);
    };
  }, [onCancel]);
  return (
    <div ref={ref} className="drop-choice" role="dialog" aria-label="Use the picture as" style={{ left: at.x + space[3], top: at.y + space[3] }}>
      <span className="drop-choice-title">This sketch has no floor plan yet.</span>
      <div className="drop-choice-actions">
        <button className="btn primary small" onClick={onPlan}>
          Use as floor plan
        </button>
        <button className="btn small" onClick={onImage}>
          Place as image
        </button>
      </div>
    </div>
  );
}
