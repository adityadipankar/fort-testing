import { useEffect, useState } from "react";
import { api } from "../api";

/**
 * Importing a floor plan under a sketch. A PDF page is drawn to an image in
 * the browser (pdf.js), so storage and the canvas only ever deal with images;
 * the image goes straight to private storage with a signed form, like a
 * project cover.
 */

export const PLAN_ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";
/** The longest side of a PDF page drawn to an image: sharp when zoomed in, still a few MB. */
const PDF_MAX_SIDE_PX = 6000;
const PDF_MAX_SCALE = 8;

export interface PlanImage {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  name: string;
  page?: number;
}

export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

async function loadPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { doc: await task.promise, close: () => void task.destroy() };
}

/** How many pages a PDF has, to ask which one to use. */
export async function pdfPageCount(file: File): Promise<number> {
  const { doc, close } = await loadPdf(file);
  const n = doc.numPages;
  close();
  return n;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that page."))), type, quality));

/** One PDF page as a JPEG on white (plans are line drawings; JPEG keeps big sheets small). */
async function renderPdfPage(file: File, pageNumber: number): Promise<PlanImage> {
  const { doc, close } = await loadPdf(file);
  try {
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(PDF_MAX_SCALE, PDF_MAX_SIDE_PX / Math.max(base.width, base.height)) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await toBlob(canvas, "image/jpeg", 0.88);
    return { blob, widthPx: canvas.width, heightPx: canvas.height, name: file.name, page: pageNumber };
  } finally {
    close();
  }
}

function imageSize(blob: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => (URL.revokeObjectURL(url), resolve({ w: img.naturalWidth, h: img.naturalHeight }));
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error("That image couldn't be opened.")));
    img.src = url;
  });
}

/** The file as an image ready to upload: a PDF page drawn, or the image itself. */
export async function planImage(file: File, page = 1): Promise<PlanImage> {
  if (isPdf(file)) return renderPdfPage(file, page);
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Use a PDF, or a PNG, JPG or WebP image.");
  const { w, h } = await imageSize(file);
  return { blob: file, widthPx: w, heightPx: h, name: file.name };
}

/** Upload the image for a room; returns the storage key to save in the sketch. */
export async function uploadPlan(roomId: string, image: PlanImage): Promise<string> {
  const form = await api.planUpload(roomId, image.blob.type);
  if (image.blob.size > form.maxBytes)
    throw new Error(`Floor plans can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB. Try a smaller image, or a PDF.`);
  const data = new FormData();
  for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
  data.append("file", image.blob);
  const res = await fetch(form.url, { method: "POST", body: data });
  if (!res.ok) throw new Error("The upload failed. Try again.");
  return form.key;
}

/** Plans uploaded in this tab, shown from memory until the sketch is saved and a signed link exists. */
const local = new Map<string, string>();
export function rememberPlan(key: string, blob: Blob) {
  local.set(key, URL.createObjectURL(blob));
}

/**
 * A link to show the sketch's plan: the copy in memory if it was uploaded in
 * this tab, else a signed link (asked again when it expires, via `refresh`).
 */
export function usePlanUrl(roomId: string, key: string | undefined) {
  const [state, setState] = useState<{ key: string; url: string | null; n: number } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!key) return;
    const mine = local.get(key);
    if (mine) return setState({ key, url: mine, n });
    let live = true;
    // The saved sketch may not name the plan yet (autosave is a moment behind): try again shortly.
    const ask = (tries: number) =>
      api.planUrl(roomId).then(
        (r) => live && setState({ key, url: r.url, n }),
        () => live && (tries > 0 ? setTimeout(() => ask(tries - 1), 1500) : setState({ key, url: null, n })),
      );
    void ask(3);
    return () => {
      live = false;
    };
  }, [roomId, key, n]);
  return { url: key && state?.key === key ? state.url : null, refresh: () => setN((x) => x + 1) };
}
