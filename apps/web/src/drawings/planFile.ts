import { areaOf, doorsAmong, isJagged, linesBehindWalls, MOST_LINES, roomClutter, roomsAmong, wallThickness, windowsInWalls, type FloorPlan, type PlanArea, type PlanOpening, type PlanPicture, type Point } from "@signal/core";
import { api } from "../api";
import type { CadAnswer } from "./cad.worker";
import { cropAround } from "./crop";
import type { AreasAsked } from "./planAreas.worker";
import { linesAround, readPlanShapes } from "./planShapes";
import { pageSvg } from "./planSvg";
import { turnedSize } from "./planTurn";
import { outerCorners } from "@signal/report";

/*
 * A floor plan file (Aditya, 2026-12-24): a PDF, whose pages keep their own
 * lines, a CAD drawing, or a picture. Everything happens in the browser. What is stored is
 * one page, as an SVG of its lines, or as a picture when it is a scan.
 */

const PICTURES = ["image/png", "image/jpeg", "image/webp"];
export const PLAN_FILES = ["application/pdf", ".dwg", ".dxf", ...PICTURES].join(",");

type Crop = FloorPlan["crop"];

export interface PageFile {
  blob: Blob;
  picture: boolean;
  /** What lines a page that seems to be a scan does have. */
  lines?: Blob;
}

/** One page, ready to crop and measure, in its own units (points or pixels). */
export interface PlanPage {
  width: number;
  height: number;
  /** The page as it looks, to show in the window. */
  url: string;
  /** How light each pixel of a part of it is, to find walls in. Null when it can't be read. */
  picture(crop: Crop, widthPx: number, heightPx: number): Promise<PlanPicture | null>;
  /** What to store. */
  file(): Promise<PageFile>;
  /** A stored page's own lines, as SVG. */
  svg?: string;
  /** How long a unit is, when the file says so. */
  mmPerUnit?: number;
  /** What a unit would be by the scale written on the page. Printed smaller or larger than it was drawn, it is wrong: a guess, no more. */
  printedMm?: number;
  /** Something about the file they should know. */
  note?: string;
}

export interface PlanFile {
  name: string;
  /** What each page of a PDF seems to be, plans first; a picture has one. */
  pages: { page: number; title: string }[];
  isPdf: boolean;
  thumbnail(page: number, widthPx: number): Promise<string>;
  open(page: number): Promise<PlanPage>;
  close(): void;
}

/** The longest side of a page drawn to show in the window. */
const SHOWN_PX = 5000;
/** The longest side of a page kept as a picture. */
const PICTURE_PX = 6000;
const MAX_SCALE = 8;
/** A page with a picture on it and fewer lines and letters than this is a scan. */
const SCAN_SHAPES = 150;
/** Lines past this are slow to show and print: a picture of the page is kept instead. */
export const MAX_SVG_BYTES = 12 * 1024 * 1024;

export const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
export const isPicture = (file: File) => PICTURES.includes(file.type);
export async function openPlanFile(file: File): Promise<PlanFile> {
  if (isPdf(file)) return openPdf(file);
  if (/\.(dwg|dxf)$/i.test(file.name)) return openCad(file);
  if (/\.(dwfx?|dgn|rvt|skp)$/i.test(file.name)) throw new Error("Rigg can't read that kind of drawing. Ask for a DWG, a DXF or a PDF of it.");
  if (!PICTURES.includes(file.type)) throw new Error("Use a PDF, a DWG or DXF drawing, or a PNG, JPG or WebP picture.");
  const url = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("That picture couldn't be opened.");
  }
  const page = { ...imagePage(img, url), file: async () => ({ blob: await grayPicture(img, img.naturalWidth, img.naturalHeight), picture: true }) };
  return { name: file.name, pages: [{ page: 1, title: "" }], isPdf: false, thumbnail: async () => url, open: async () => page, close: () => URL.revokeObjectURL(url) };
}

/** A CAD drawing: everything drawn at full size in it is the page. */
async function openCad(file: File): Promise<PlanFile> {
  const data = await file.arrayBuffer();
  const worker = new Worker(new URL("./cad.worker.ts", import.meta.url), { type: "module" });
  const answer = await new Promise<CadAnswer>((resolve) => {
    worker.onmessage = (e: MessageEvent<CadAnswer>) => resolve(e.data);
    worker.onerror = () => resolve({ error: "That drawing couldn't be opened." });
    worker.postMessage({ file: data, name: file.name }, [data]);
  }).finally(() => worker.terminate());
  if ("error" in answer) throw new Error(answer.error);
  const { svg, width, height, mmPerUnit, missing } = answer.drawing;
  const page = await linesPage(svg, width, height);
  const note = missing.length ? `Part of this drawing is in ${missing.length === 1 ? "another file" : "other files"} (${missing.join(", ")}). Ask for one with ${missing.length === 1 ? "it" : "them"} bound in if something is missing.` : undefined;
  return { name: file.name, pages: [{ page: 1, title: "" }], isPdf: false, thumbnail: async () => page.url, open: async () => ({ ...page, mmPerUnit: mmPerUnit ?? undefined, note }), close: () => URL.revokeObjectURL(page.url) };
}

/** A plan already in the package, to change its crop, scale or outline. */
export async function openStoredPlan(plan: FloorPlan, link: string): Promise<PlanPage> {
  // Read as a file of our own where storage allows it, so its walls can be found again.
  let url = link;
  let svg: string | undefined;
  try {
    const res = await fetch(link);
    if (res.ok) {
      const blob = await res.blob();
      url = URL.createObjectURL(blob);
      if (!plan.picture) svg = await blob.text();
    }
  } catch {
    // It can still be shown.
  }
  // The size it was saved with: an SVG's own can be rounded, and a scan's is in pixels.
  return { ...imagePage(await loadImage(url), url, plan.width, plan.height), svg, file: () => Promise.reject(new Error("It is stored already.")) };
}

/** A page as the lines that were kept of it. */
export async function linesPage(svg: string, width: number, height: number): Promise<PlanPage> {
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  return { ...imagePage(await loadImage(url), url, width, height), file: async () => ({ blob, picture: false }) };
}

/** A page that is a picture, turned clockwise about its middle. `blob` is the picture before it was. */
export async function turnedPicture(blob: Blob, from: { width: number; height: number }, deg: number): Promise<PlanPage> {
  const src = URL.createObjectURL(blob);
  try {
    const img = await loadImage(src);
    const { width, height } = turnedSize(from, deg);
    const k = Math.min(img.naturalWidth / from.width, PICTURE_PX / Math.max(width, height));
    const { canvas, ctx } = canvasOf(width * k, height * k);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(img, (-from.width * k) / 2, (-from.height * k) / 2, from.width * k, from.height * k);
    const picture = await grayPicture(canvas, canvas.width, canvas.height);
    const url = URL.createObjectURL(picture);
    return { ...imagePage(await loadImage(url), url, width, height), file: async () => ({ blob: picture, picture: true }) };
  } finally {
    URL.revokeObjectURL(src);
  }
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That floor plan couldn't be opened."));
    img.src = url;
  });

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}
const lightness = (d: Uint8ClampedArray, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
function pictureOf(canvas: HTMLCanvasElement): PlanPicture {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const light = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < light.length; i++) light[i] = lightness(data, i * 4);
  return { width: canvas.width, height: canvas.height, light };
}
const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that page."))), type, quality));

/** A picture in gray on white, no larger than it needs to be. */
async function grayPicture(img: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const k = Math.min(1, PICTURE_PX / Math.max(width, height));
  const { canvas, ctx } = canvasOf(width * k, height * k);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = lightness(d, i);
  ctx.putImageData(pixels, 0, 0);
  return toBlob(canvas, "image/jpeg", 0.88);
}

/** `width` and `height`: the page's own, when the picture of it has another number of pixels. */
function imagePage(img: HTMLImageElement, url: string, width = img.naturalWidth, height = img.naturalHeight): Omit<PlanPage, "file"> {
  const [kx, ky] = [img.naturalWidth / width, img.naturalHeight / height];
  return {
    width,
    height,
    url,
    picture: async (crop, w, h) => {
      const { canvas, ctx } = canvasOf(w, h);
      try {
        ctx.drawImage(img, crop.x * kx, crop.y * ky, crop.width * kx, crop.height * ky, 0, 0, canvas.width, canvas.height);
        return pictureOf(canvas);
      } catch {
        // From storage that doesn't let its pixels be read.
        return null;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/** What pdf.js fetches when a file needs it: picture decoders for scans, and fonts a file leaves out. */
const ASSETS = import.meta.glob<string>(["../../node_modules/pdfjs-dist/wasm/*.wasm", "../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}"], { query: "?url", import: "default" });
class Assets {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = await Object.entries(ASSETS).find(([path]) => path.endsWith(`/${filename}`))?.[1]();
    if (!url) throw new Error(`No ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

async function openPdf(file: File): Promise<PlanFile> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // Letters come as shapes, and pictures as plain pixels, for planSvg.ts to write out.
    disableFontFace: true,
    // Showing a page would otherwise use its letters' shapes up before they are written out.
    fontExtraProperties: true,
    isOffscreenCanvasSupported: false,
    useWorkerFetch: false,
    BinaryDataFactory: Assets,
  });
  const doc = await task.promise.catch((e: { name?: string }) => {
    throw new Error(e?.name === "PasswordException" ? "This PDF is locked with a password. Save a copy without one and try again." : "That PDF couldn't be opened.");
  });
  const layers = await doc.getOptionalContentConfig();
  const urls: string[] = [];
  const render = async (page: number, scale: number, part?: Crop) => {
    const p = await doc.getPage(page);
    const viewport = p.getViewport({ scale, offsetX: part ? -part.x * scale : 0, offsetY: part ? -part.y * scale : 0 });
    const { canvas, ctx } = canvasOf((part?.width ?? viewport.width / scale) * scale, (part?.height ?? viewport.height / scale) * scale);
    await p.render({ canvas, canvasContext: ctx, viewport }).promise;
    return canvas;
  };
  return {
    name: file.name,
    pages: await pagesOf(doc),
    isPdf: true,
    thumbnail: async (page, widthPx) => {
      const { width } = (await doc.getPage(page)).getViewport({ scale: 1 });
      return (await render(page, widthPx / width)).toDataURL("image/png");
    },
    open: async (page) => {
      const p = await doc.getPage(page);
      const { width, height } = p.getViewport({ scale: 1 });
      const scaleTo = (px: number) => Math.min(MAX_SCALE, px / Math.max(width, height));
      const shown = await toBlob(await render(page, scaleTo(SHOWN_PX)), "image/png");
      return {
        width,
        height,
        url: urls[urls.push(URL.createObjectURL(shown)) - 1]!,
        printedMm: await linesOf(doc, page).then((lines) => printedMm(lines.map((l) => l.text)), () => undefined),
        picture: async (crop, w) => pictureOf(await render(page, w / crop.width, crop)),
        file: async () => {
          const { svg, shapes, images } = await pageSvg(p, pdfjs.OPS, layers);
          const blob = new Blob([svg], { type: "image/svg+xml" });
          if (blob.size <= MAX_SVG_BYTES && !(images && shapes < SCAN_SHAPES)) return { blob, picture: false };
          const canvas = await render(page, scaleTo(PICTURE_PX));
          return { blob: await grayPicture(canvas, canvas.width, canvas.height), picture: true, ...(shapes && blob.size <= MAX_SVG_BYTES ? { lines: blob } : {}) };
        },
      };
    },
    close: () => (urls.forEach((u) => URL.revokeObjectURL(u)), void task.destroy()),
  };
}

const MM_PER_POINT = 25.4 / 72;
/** A page that names no scale is taken for a usual one, 1:100, to know a room from a table by. */
export const GUESSED_MM_PER_UNIT = 100 * MM_PER_POINT;
/** A CAD drawing that doesn't tell its units is taken for a building this long, for the same reason. */
export const GUESSED_CAD_MM = 20_000;
/** Smaller than these are details, larger ones are maps. */
const [LEAST_RATIO, MOST_RATIO] = [15, 500];

/** How long a point of the page is by the scales written on it. Of several, the plan is the one drawn smallest. */
export function printedMm(texts: readonly string[]): number | undefined {
  const ratios = texts.flatMap((t) => [
    ...[...t.matchAll(/\b1\s*:\s*(\d{2,4})\b/g)].map((m) => Number(m[1])),
    // 1/4" = 1'-0", or 1 1/2" = 1'
    ...[...t.matchAll(/(?:(\d+)[\s-]+)?(\d+)(?:\s*\/\s*(\d+))?\s*(?:"|”|″|'')\s*=\s*1\s*(?:'|’|′)/g)].map((m) => 12 / (Number(m[1] ?? 0) + Number(m[2]) / Number(m[3] ?? 1))),
  ]);
  const usual = ratios.filter((n) => n >= LEAST_RATIO && n <= MOST_RATIO);
  return usual.length ? Math.max(...usual) * MM_PER_POINT : undefined;
}

/** Words a sheet is titled with, the likeliest floor plans first. */
const TITLES = [/\bfloor ?plan|\bfurniture (plan|layout)|\broom (plan|layout)|\bspace plan/i, /\bplans?\b|\blayouts?\b/i, /\belevations?\b|\bsections?\b|\bdetails?\b|\bschedules?\b|\bdiagrams?\b|\briser\b|\bnotes\b|\blegend\b|\bindex\b/i];
/** A title is a few words, not a sentence in the notes. */
const TITLE_CHARS = 60;
const INDEX_TITLES = 4;

type PdfDocument = Awaited<ReturnType<(typeof import("pdfjs-dist"))["getDocument"]>["promise"]>;

/** Every page with the title it seems to have, plans first and otherwise in the file's order. */
async function pagesOf(doc: PdfDocument): Promise<PlanFile["pages"]> {
  const pages: { page: number; title: string; rank: number }[] = [];
  for (let page = 1; page <= doc.numPages; page++) {
    let [title, rank, size] = ["", TITLES.length, 0];
    const titles: { text: string; size: number }[] = [];
    if (doc.numPages > 1)
      for (const line of await linesOf(doc, page).catch(() => [])) {
        const text = line.text.replace(/\s+/g, " ").trim();
        const r = TITLES.findIndex((t) => t.test(text));
        if (r < 0 || text.length > TITLE_CHARS) continue;
        titles.push({ text, size: line.size });
        // The largest one is the sheet's title; among equals, the likelier.
        if (line.size > size * 1.05 || (line.size > size * 0.95 && r < rank)) [title, rank, size] = [text, r, line.size];
      }
    // A page that names one drawing after another is the list of them.
    if (new Set(titles.filter((t) => t.size > size * 0.95).map((t) => t.text)).size >= INDEX_TITLES) [title, rank] = ["", TITLES.length];
    pages.push({ page, title: title.charAt(0).toUpperCase() + title.slice(1), rank });
  }
  return pages.sort((a, b) => a.rank - b.rank || a.page - b.page).map(({ page, title }) => ({ page, title }));
}

/** A page's text by line, with how large it is written. */
async function linesOf(doc: PdfDocument, page: number): Promise<{ text: string; size: number }[]> {
  const { items } = await (await doc.getPage(page)).getTextContent();
  const lines: { text: string; size: number }[] = [];
  let open = false;
  for (const item of items) {
    if (!("str" in item)) continue;
    const size = Math.hypot(item.transform[2], item.transform[3]);
    const last = lines[lines.length - 1];
    if (open && last && Math.abs(last.size - size) < 0.5) last.text += item.str;
    else if (item.str.trim()) lines.push({ text: item.str, size });
    open = !item.hasEOL;
  }
  return lines;
}

// ---------------------------------------------------------------------------

/** The longest side of the picture walls are found in, and how fine it needs to be. */
const WALLS_PX = 1500;
const WALLS_MM_PER_PX = 10;
/** Give up rather than leave someone waiting. */
const WALLS_MS = 15_000;

/** What was kept of the page, fine enough to see its walls, or `fine` times that: `k` pixels to a unit. */
export async function wallsPicture(page: PlanPage, crop: Crop, mmPerUnit: number, fine = 1): Promise<{ picture: PlanPicture; k: number } | null> {
  const k = Math.min(WALLS_PX / Math.max(crop.width, crop.height), mmPerUnit / WALLS_MM_PER_PX) * fine;
  const picture = await page.picture(crop, crop.width * k, crop.height * k);
  return picture && { picture, k };
}

/** How long what was kept of a page without a scale may be, in millimeters. A page is cropped to its room, so a room's size is tried first. */
const LIKELY_MM = [5000, 8000, 12000];
/** An outline with more corners than this follows something other than walls. */
const MOST_CORNERS = 16;

/**
 * The room around a point, as corners in the page's units. Null when no walls
 * close around it. Walls are told by their thickness and length, so a page
 * without a scale (`mmPerUnit` null) is looked through at a few likely sizes.
 */
export async function findRoom(page: PlanPage, crop: Crop, mmPerUnit: number | null, at: Point): Promise<Point[] | null> {
  if (mmPerUnit) return roomAt(page, crop, mmPerUnit, at);
  let best: Point[] | null = null;
  for (const long of LIKELY_MM) {
    const found = await roomAt(page, crop, long / Math.max(crop.width, crop.height), at);
    if (found && found.length <= MOST_CORNERS) return found;
    if (found && (!best || found.length < best.length)) best = found;
  }
  return best;
}

async function roomAt(page: PlanPage, crop: Crop, mmPerUnit: number, at: Point): Promise<Point[] | null> {
  const seen = await wallsPicture(page, crop, mmPerUnit);
  if (!seen) return null;
  const { picture, k } = seen;
  const found = await inWorker<Point[] | null>({ picture, mmPerPx: mmPerUnit / k, at: { x: (at.x - crop.x) * k, y: (at.y - crop.y) * k } }, null);
  return found && found.map((p) => ({ x: crop.x + p.x / k, y: crop.y + p.y / k }));
}

/**
 * Every room Rigg can draw on what was kept of the page, largest first, as
 * corners in the page's units (Aditya, 2026-12-25: Auto draw shows all the
 * rooms, to pick from). Without a scale, the size that shows the most rooms.
 */
export async function findAllRooms(page: PlanPage, crop: Crop, mmPerUnit: number | null, every = false): Promise<Point[][]> {
  const tries = mmPerUnit ? [mmPerUnit] : LIKELY_MM.map((long) => long / Math.max(crop.width, crop.height));
  const found = await Promise.all(
    tries.map(async (mm) => {
      const seen = await wallsPicture(page, crop, mm);
      if (!seen) return [];
      const { picture, k } = seen;
      const rooms = await inWorker<Point[][]>({ picture, mmPerPx: mm / k }, []);
      return rooms.map((room) => room.map((p) => ({ x: crop.x + p.x / k, y: crop.y + p.y / k })));
    }),
  );
  // What every size shows, to catch on; else the size that shows the most rooms, with the plainest outlines when two sizes show as many.
  if (every) return found.flat();
  const corners = (rooms: Point[][]) => rooms.reduce((sum, r) => sum + r.length, 0);
  return found.reduce((best, rooms) => (rooms.length > best.length || (rooms.length === best.length && corners(rooms) < corners(best)) ? rooms : best), []);
}

/** The walls are found beside the page. `none` when that takes too long or fails. */
async function inWorker<T>(ask: { picture: PlanPicture; mmPerPx: number; at?: Point }, none: T): Promise<T> {
  const worker = new Worker(new URL("./planOutline.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<T>((resolve) => {
      const timer = setTimeout(() => resolve(none), WALLS_MS);
      const done = (found: T) => (clearTimeout(timer), resolve(found));
      worker.onmessage = (e: MessageEvent<T>) => done(e.data);
      worker.onerror = () => done(none);
      worker.postMessage(ask, [ask.picture.light.buffer as ArrayBuffer]);
    });
  } finally {
    worker.terminate();
  }
}

/** What finding a room's corners by itself is up against: nothing much, a lot drawn on its floor, more rooms than one, or walls it can't make out. An outline that comes out jagged followed something else than walls. */
export type RoomLook = "clear" | "busy" | "several" | "unclear";
/** More of the floor than this drawn on, and what stands there gets taken for walls. A meeting table with its chairs, or a room's name with its lights and switches, takes a quarter; a tiled floor all of it. */
const BUSY = 0.4;

/** A room this small in what was kept of the page has others around it. */
const ONE_OF_SEVERAL = 0.2;

export interface RoomSeen {
  look: RoomLook;
  /** Its corners. Null where they can't be told, or where it takes a click to tell which room. */
  room: Point[] | null;
}

/** Tries it, in the middle of what was kept of the page and off to one side in case something stands there, and tells how that went. */
export async function lookAtRoom(page: PlanPage, crop: Crop, mmPerUnit: number | null): Promise<RoomSeen> {
  const at = (x: number, y: number) => ({ x: crop.x + crop.width * x, y: crop.y + crop.height * y });
  const [middle, beside] = await Promise.all([findRoom(page, crop, mmPerUnit, at(0.5, 0.5)), findRoom(page, crop, mmPerUnit, at(0.35, 0.4))]);
  const room = [middle, beside].find((r) => r && r.length <= MOST_CORNERS && !isJagged(r));
  if (!room) return { look: "unclear", room: null };
  if (areaOf(room) < ONE_OF_SEVERAL * crop.width * crop.height) return { look: "several", room: null };
  const seen = await wallsPicture(page, crop, mmPerUnit ?? LIKELY_MM[0]! / Math.max(crop.width, crop.height));
  if (!seen) return { look: "unclear", room };
  return { look: roomClutter(seen.picture, room.map((p) => ({ x: (p.x - crop.x) * seen.k, y: (p.y - crop.y) * seen.k }))) > BUSY ? "busy" : "clear", room };
}

/** The longest side of the picture a whole page is looked through in. */
const ROOMS_PX = 2400;

/** The rooms among a drawing's closed shapes, in the page's units. */
export async function findRooms(page: PlanPage, mmPerUnit: number, shapes: Point[][]): Promise<Point[][]> {
  if (!shapes.length) return [];
  const k = Math.min(ROOMS_PX / Math.max(page.width, page.height), mmPerUnit / WALLS_MM_PER_PX);
  const picture = await page.picture({ x: 0, y: 0, width: page.width, height: page.height }, page.width * k, page.height * k);
  const to = (by: number) => (pts: Point[]) => pts.map((p) => ({ x: p.x * by, y: p.y * by }));
  return picture ? roomsAmong(picture, mmPerUnit / k, shapes.map(to(k))).map(to(1 / k)) : [];
}

/** Of a room's longest side, how thick its walls are taken for where a picture without a scale doesn't tell: 150 mm for a room of 6 m. */
const USUAL_WALL = 0.025;

/**
 * How thick the drawing shows each of the room's walls, in the page's units.
 * Null for one it doesn't tell. A picture without a scale (`mmPerUnit` null)
 * has them measured for a room of a few likely sizes, the one that tells most
 * walls counting, and the rest are taken to be like those.
 */
export async function measureWalls(page: PlanPage, mmPerUnit: number | null, room: Point[]): Promise<(number | null)[]> {
  if (mmPerUnit) return wallsAt(page, mmPerUnit, room);
  const across = (of: "x" | "y") => Math.max(...room.map((p) => p[of])) - Math.min(...room.map((p) => p[of]));
  const long = Math.max(across("x"), across("y"));
  let best: (number | null)[] = [];
  const told = (all: (number | null)[]) => all.filter((t): t is number => t !== null).sort((x, y) => x - y);
  for (const size of LIKELY_MM) {
    const found = await wallsAt(page, size / long, room);
    if (told(found).length > told(best).length) best = found;
    if (told(best).length === room.length) return best;
  }
  const some = told(best);
  const usual = some[Math.floor(some.length / 2)] ?? long * USUAL_WALL;
  return room.map((_, i) => best[i] ?? usual);
}

/** The same for a single wall, which has no room to be on the outside of: it is on the side where the drawing shows it, `across` when that is the other one. */
export async function measureLone(page: PlanPage, mmPerUnit: number | null, wall: Point[]): Promise<{ thick: number | null; across: boolean }> {
  const long = Math.hypot(wall[1]!.x - wall[0]!.x, wall[1]!.y - wall[0]!.y);
  for (const mm of mmPerUnit ? [mmPerUnit] : LIKELY_MM.map((size) => size / long)) {
    // There and back, each with its own side.
    const [here, there] = await wallsAt(page, mm, wall);
    if (here || there) return { thick: here ?? there!, across: !here };
  }
  return { thick: mmPerUnit ? null : long * USUAL_WALL, across: false };
}

/** A straight line the picture has: a wall's face, from one corner to the next. */
export interface PictureLine {
  a: Point;
  b: Point;
}
/** What a corner placed on the sheet catches on (Aditya, 2026-12-25): the corners and faces of the walls the picture shows, in the page's units. */
export interface PictureLines {
  corners: Point[];
  lines: PictureLine[];
}

/** The walls of every room Rigg can make out in what was kept of the page, both faces, as corners and lines to catch on. Empty when it can't make out any. */
export async function pictureLines(page: PlanPage, crop: Crop, mmPerUnit: number | null): Promise<PictureLines> {
  const rooms = await findAllRooms(page, crop, mmPerUnit, true);
  const faces = await Promise.all(
    rooms.map(async (room) => {
      const walls = await measureWalls(page, mmPerUnit, room).catch(() => room.map(() => null));
      return [room, outerCorners({ room, walls, mmPerUnit: mmPerUnit ?? LIKELY_MM[1]! / Math.max(crop.width, crop.height) })];
    }),
  );
  const corners: Point[] = [];
  const lines: PictureLine[] = [];
  for (const shape of faces.flat()) {
    shape.forEach((p, i) => {
      corners.push({ x: p.x, y: p.y });
      const q = shape[(i + 1) % shape.length]!;
      if (Math.hypot(q.x - p.x, q.y - p.y) > 1e-6) lines.push({ a: { x: p.x, y: p.y }, b: { x: q.x, y: q.y } });
    });
  }
  return { corners, lines };
}

/** How far behind a wall's face its back may be, and how near each other two lines are one, of the room's longest side. */
const [BEHIND, ONE_LINE] = [0.15, 0.003];

/** Where the drawing has a line or an end behind each of the room's walls, in the page's units from its face: what the back of a wall catches on when it is pulled. */
export async function linesBehind(page: PlanPage, room: Point[]): Promise<number[][]> {
  const [xs, ys] = [room.map((p) => p.x), room.map((p) => p.y)];
  const long = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  // Only so fine as a room of this size needs: its scale may not be known.
  const mm = LIKELY_MM[1]! / long;
  const part = cropAround(room, mm, page);
  const seen = await wallsPicture(page, part, mm, 2);
  if (!seen) return room.map(() => []);
  const { picture, k } = seen;
  return linesBehindWalls(picture, room.map((p) => ({ x: (p.x - part.x) * k, y: (p.y - part.y) * k })), long * BEHIND * k, Math.max(1.5, long * ONE_LINE * k)).map((all) => all.map((t) => t / k));
}

async function wallsAt(page: PlanPage, mmPerUnit: number, room: Point[]): Promise<(number | null)[]> {
  // The walls are outside the outline, and a crop can run right along it.
  const part = cropAround(room, mmPerUnit, page);
  const seen = await wallsPicture(page, part, mmPerUnit, 2);
  if (!seen) return room.map(() => null);
  const { picture, k } = seen;
  return wallThickness(picture, mmPerUnit / k, room.map((p) => ({ x: (p.x - part.x) * k, y: (p.y - part.y) * k }))).map((t) => t && t / k);
}

/** The windows and gaps the drawing shows in the room's walls, in the page's units, after the doors found from their swings. */
export async function findOpenings(page: PlanPage, mmPerUnit: number, room: Point[], walls: readonly (number | null | undefined)[], doors: readonly PlanOpening[], only?: readonly number[]): Promise<PlanOpening[]> {
  const part = cropAround(room, mmPerUnit, page);
  const seen = await wallsPicture(page, part, mmPerUnit, 2);
  if (!seen) return [...doors];
  const { picture, k } = seen;
  const to = (p: Point): Point => ({ x: (p.x - part.x) * k, y: (p.y - part.y) * k });
  const from = (p: Point): Point => ({ x: part.x + p.x / k, y: part.y + p.y / k });
  const found = windowsInWalls(picture, mmPerUnit / k, room.map(to), walls.map((w) => (w == null ? w : w * k)), doors.map((d) => ({ ...d, a: to(d.a), b: to(d.b) })), only);
  return [...doors, ...doorsAmong(picture, mmPerUnit / k, room.map(to), found).map((o) => ({ ...o, a: from(o.a), b: from(o.b) }))];
}

/** Without a scale, a room's walls are taken to be this thick, and the room to be no smaller or larger than this, to know how wide a door is. */
const [WALL_MM, ROOM_MM] = [150, [3000, 15_000]] as const;

/**
 * Everything the drawing shows of a room that was found (Aditya, 2026-12-25):
 * how thick its walls are, and the doors, windows and gaps in them. `doorsAt`
 * has the ones told by their lines, for a scale.
 */
export async function readRoom(page: PlanPage, mmPerUnit: number | null, room: Point[], doorsAt: (mmPerUnit: number) => PlanOpening[]): Promise<{ walls: (number | null)[]; openings: PlanOpening[] }> {
  const walls = await measureWalls(page, mmPerUnit, room);
  const across = (of: "x" | "y") => Math.max(...room.map((p) => p[of])) - Math.min(...room.map((p) => p[of]));
  const long = Math.max(across("x"), across("y"));
  const told = walls.filter((t): t is number => t !== null).sort((a, b) => a - b);
  const usual = told[Math.floor(told.length / 2)] ?? long * USUAL_WALL;
  const mm = mmPerUnit ?? Math.min(ROOM_MM[1] / long, Math.max(ROOM_MM[0] / long, WALL_MM / usual));
  return { walls, openings: await findOpenings(page, mm, room, walls, doorsAt(mm)).catch(() => []) };
}

/** Store a floor plan for a package; its key goes in the package's document. */
export async function uploadPackagePlan(packageId: string, blob: Blob): Promise<string> {
  const form = await api.packagePlanUpload(packageId, blob.type);
  if (blob.size > form.maxBytes) throw new Error(`Floor plans can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB. Try a smaller picture, or a PDF.`);
  const data = new FormData();
  for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
  data.append("file", blob);
  const res = await fetch(form.url, { method: "POST", body: data });
  if (!res.ok) throw new Error("The upload failed. Check the connection and try again.");
  return form.key;
}

// ── Areas to fill ───────────────────────────────────────────────────────────

/** The longest side of the picture areas are found in. */
const AREAS_PX = 2000;
/** Lines that miss each other by this much were meant to meet: in millimeters, and at most of what the sheet shows. */
const [MEET_MM, MEET_SHARE] = [12, 0.0005];
/** How wide a door usually is, to tell a page's scale by. */
const DOOR_MM = 850;

/**
 * Every closed area of a stored page, smallest first, in its units (Aditya,
 * 2026-12-26). From its own lines where it has them, so that even a thin wall
 * keeps its edges; a scan, or a page with too many lines, is looked at as a
 * picture. `mmPerUnit` is null for a picture without a scale.
 */
export async function closedAreasOf(page: PlanPage, crop: Crop, mmPerUnit: number | null, guessed = false): Promise<PlanArea[]> {
  const shapes = page.svg ? readPlanShapes(page.svg) : null;
  if (shapes) {
    const { lines, swings } = linesAround(shapes);
    if (lines.length <= MOST_LINES) {
      const most = Math.max(crop.width, crop.height) * MEET_SHARE;
      const usual = swings.sort((a, b) => a - b)[Math.floor(swings.length / 2)];
      const mm = guessed && usual ? DOOR_MM / usual : (mmPerUnit ?? GUESSED_MM_PER_UNIT);
      return askAreas({ lines, mmPerUnit: mm, slack: guessed ? most : Math.min(most, MEET_MM / mm) });
    }
  }
  const k = AREAS_PX / Math.max(crop.width, crop.height);
  const [picture, rooms] = await Promise.all([page.picture(crop, crop.width * k, crop.height * k), findAllRooms(page, crop, mmPerUnit).catch(() => [])]);
  if (!picture) throw new Error("The drawing couldn't be read.");
  const areas = await askAreas({ picture, rooms: rooms.map((r) => r.map((p) => ({ x: (p.x - crop.x) * k, y: (p.y - crop.y) * k }))) });
  const back = (r: Point[]) => r.map((p) => ({ x: crop.x + p.x / k, y: crop.y + p.y / k }));
  return areas.map((a) => ({ ring: back(a.ring), holes: a.holes.map(back) }));
}
const askAreas = (ask: AreasAsked): Promise<PlanArea[]> => {
  const worker = new Worker(new URL("./planAreas.worker.ts", import.meta.url), { type: "module" });
  return new Promise<PlanArea[]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The drawing took too long to read.")), WALLS_MS);
    worker.onmessage = (e: MessageEvent<PlanArea[]>) => (clearTimeout(timer), resolve(e.data));
    worker.onerror = () => (clearTimeout(timer), reject(new Error("The drawing couldn't be read.")));
    worker.postMessage(ask);
  }).finally(() => worker.terminate());
};
