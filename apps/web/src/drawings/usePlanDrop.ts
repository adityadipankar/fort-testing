import { useCallback, useEffect, useRef } from "react";
import { fontWeight, palette, print } from "@signal/tokens";
import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";

/*
 * An empty floor plan sheet takes the plan where it goes: a file dropped
 * anywhere on the sheet, or picked with the button on it. The sheets are drawn
 * in a frame of their own, which has its own events.
 */

export const DROP_CSS =
  // The drop line is the app speaking, so it is set in the app's own typeface (Aditya, 2026-12-25).
  `@font-face{font-family:"Geist Variable";src:url("${geist}") format("woff2");font-weight:${fontWeight.light} ${fontWeight.heavy};font-style:normal;font-display:swap;}` +
  `.plan-drop.over{outline:${print.rule * 2}pt solid ${palette.azure[600]};}.plan-drop.over p{color:${palette.azure[600]};}` +
  `.plan-drop button:hover{color:${palette.print.ink};}.plan-drop button:focus-visible{outline:${print.rule * 2}pt solid ${palette.azure[600]};outline-offset:${print.rule * 2}pt;}`;

const hasFile = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

export function usePlanDrop({ onFile, onUpload }: { onFile: (part: string, file: File) => void; onUpload: (part: string) => void }) {
  const act = useRef({ onFile, onUpload });
  act.current = { onFile, onUpload };
  const heard = useRef<Document | null>(null);
  // A file let go of beside a sheet would open in place of the app.
  useEffect(() => {
    const miss = (e: DragEvent) => {
      if (!hasFile(e) || e.defaultPrevented) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = "none";
    };
    window.addEventListener("dragover", miss);
    window.addEventListener("drop", miss);
    return () => {
      window.removeEventListener("dragover", miss);
      window.removeEventListener("drop", miss);
    };
  }, []);
  const onDraw = useCallback((el: HTMLIFrameElement) => {
    const d = el.contentDocument;
    if (!d || heard.current === d) return;
    heard.current = d;
    const zoneAt = (e: Event) => (e.target as Element | null)?.closest?.(".page")?.querySelector<HTMLElement>(".plan-drop") ?? null;
    const partOf = (zone: Element) => zone.closest<HTMLElement>(".page")!.dataset.block!;
    const light = (zone: Element | null) => d.querySelectorAll(".plan-drop").forEach((z) => z.classList.toggle("over", z === zone));
    d.addEventListener("dragover", (e) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      const zone = zoneAt(e);
      e.dataTransfer!.dropEffect = zone ? "copy" : "none";
      light(zone);
    });
    d.addEventListener("dragleave", (e) => !e.relatedTarget && light(null));
    d.addEventListener("drop", (e) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      light(null);
      const [zone, file] = [zoneAt(e), e.dataTransfer!.files[0]];
      if (zone && file) act.current.onFile(partOf(zone), file);
    });
    d.addEventListener("click", (e) => {
      const button = (e.target as Element).closest(".plan-drop button");
      if (button) act.current.onUpload(partOf(button));
    });
  }, []);
  return onDraw;
}
