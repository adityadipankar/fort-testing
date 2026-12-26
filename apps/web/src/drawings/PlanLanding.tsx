import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorPlan } from "@signal/core";
import { Icon } from "../ui/Icon";
import { isCad } from "./FloorPlanSteps";
import { GUESSED_CAD_MM, GUESSED_MM_PER_UNIT, MAX_SVG_BYTES, openPlanFile, uploadPackagePlan, type PlanFile, type PlanPage } from "./planFile";
import { extrasOf, readPlanShapes, writePlanShapes } from "./planShapes";
import { Pages, Waiting } from "./PlanStage";

/** What was stored of a file that landed. */
export interface Landed {
  blob: Blob;
  /** The page with everything on it, when some of its layers start switched off. */
  whole?: Blob;
  /** It came as a picture, which is cropped first. */
  picture: boolean;
  /** Something about the file they should know. */
  note?: string;
}

/** A CAD drawing with the layers a sheet seldom needs switched off, and all of it to switch them on again. */
async function cadPage(page: PlanPage): Promise<{ blob: Blob; picture: boolean; whole?: Blob }> {
  const { blob: whole, picture } = await page.file();
  const all = readPlanShapes(await whole.text());
  const off = all && extrasOf(all);
  const blob = off?.size ? new Blob([writePlanShapes(all!, off)], { type: "image/svg+xml" }) : whole;
  if (blob.size > MAX_SVG_BYTES) throw new Error("This drawing is too large to draw on a sheet. Ask for one with only this floor in it, or a PDF of it.");
  return { blob, picture, whole: blob !== whole && whole.size <= MAX_SVG_BYTES ? whole : undefined };
}

/**
 * A PDF dropped on a room's sheet (Aditya, 2026-12-24): pick its page, and that
 * page is on the sheet as it is. Nothing is asked: what to keep of it, its
 * scale and its room are tools for afterwards (PlanEditor.tsx). A picture
 * (Aditya, 2026-12-25) lands whole the same way, and is cropped right there.
 * So does a DWG or DXF (Aditya, 2026-12-26), at its own scale when it has one
 * and with its furniture, text and dimensions switched off.
 */
export function PlanLanding({ packageId, roomName, file: source, panel, onClose, onLanded }: { packageId: string; roomName: string; file: File; /** Where its settings go. */ panel: HTMLElement | null; onClose: () => void; onLanded: (plan: FloorPlan, landed: Landed) => void }) {
  const [file, setFile] = useState<PlanFile | null>(null);
  const [landing, setLanding] = useState(false);
  const [error, setError] = useState("");
  const live = useRef(true);
  const done = useRef(onLanded);
  done.current = onLanded;

  const land = async (f: PlanFile, no: number) => {
    setLanding(true);
    setError("");
    try {
      const page = await f.open(no);
      const cad = isCad(f.name);
      const { blob, picture, whole } = cad ? await cadPage(page) : { ...(await page.file()), whole: undefined };
      if (!live.current) return;
      const [key, full] = await Promise.all([uploadPackagePlan(packageId, blob), whole && uploadPackagePlan(packageId, whole)]);
      if (!live.current) return;
      const { width, height } = page;
      const guess = cad ? GUESSED_CAD_MM / Math.max(width, height) : (page.printedMm ?? GUESSED_MM_PER_UNIT);
      done.current({ key, ...(full ? { full } : {}), name: f.name.slice(0, 300), page: no, ...(picture ? { picture } : {}), width, height, crop: { x: 0, y: 0, width, height }, ...(page.mmPerUnit ? { mmPerUnit: page.mmPerUnit } : { mmPerUnit: guess, unscaled: true }), unlocked: true, room: [] }, { blob, whole, picture: !f.isPdf && !cad, note: page.note });
    } catch (e) {
      if (!live.current) return;
      setLanding(false);
      setError(e instanceof Error ? e.message : "Couldn't read that page. Try again.");
    }
  };
  const start = useRef(land);
  start.current = land;
  useEffect(() => {
    live.current = true;
    let open: PlanFile | undefined;
    openPlanFile(source).then(
      (f) => {
        open = f;
        if (!live.current) return f.close();
        setFile(f);
        // One page needs no choosing.
        if (f.pages.length === 1) void start.current(f, 1);
      },
      (e) => live.current && setError(e instanceof Error ? e.message : "That file couldn't be opened."),
    );
    return () => {
      live.current = false;
      open?.close();
    };
  }, [source]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pages = file && !landing && file.pages.length > 1;
  return (
    <>
      {pages ? <Pages file={file} picked={null} onPick={(no) => void land(file, no)} /> : <div className="fp-wait">{!error && <Waiting>{landing ? (`Putting the ${!file || file.isPdf ? "page" : isCad(file.name) ? "drawing" : "picture"} on the sheet`) : "Opening the file"}</Waiting>}</div>}
      {panel &&
        createPortal(
          <div className="fp-settings">
            <div className="panel-head">
              <span className="grow ellipsis">Floor plan</span>
              <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
                <Icon name="close" size="sm" />
              </button>
            </div>
            <div className="section fp-now">
              <p>{roomName}</p>
              {pages && <p>Pick the page with this room on it.</p>}
              {error && (
                <div className="auth-error" role="alert">
                  <Icon name="alert" />
                  <span>{error}</span>
                </div>
              )}
              <div className="btn-row">
                {error && file?.pages.length === 1 && (
                  <button type="button" className="btn primary" onClick={() => void land(file, 1)}>
                    Try again
                  </button>
                )}
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          panel,
        )}
    </>
  );
}
