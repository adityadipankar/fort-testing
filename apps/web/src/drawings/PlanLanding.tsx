import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorPlan } from "@signal/core";
import { Icon } from "../ui/Icon";
import { GUESSED_MM_PER_UNIT, openPlanFile, uploadPackagePlan, type PlanFile } from "./planFile";
import { Pages, Waiting } from "./PlanStage";

/**
 * A PDF dropped on a room's sheet (Aditya, 2026-12-24): pick its page, and that
 * page is on the sheet as it is. Nothing is asked: what to keep of it, its
 * scale and its room are tools for afterwards (PlanEditor.tsx). A picture
 * (Aditya, 2026-12-25) lands whole the same way, and is cropped right there.
 */
export function PlanLanding({ packageId, roomName, file: source, panel, onClose, onLanded }: { packageId: string; roomName: string; file: File; /** Where its settings go. */ panel: HTMLElement | null; onClose: () => void; onLanded: (plan: FloorPlan, blob: Blob, picture: boolean) => void }) {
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
      const { blob, picture } = await page.file();
      if (!live.current) return;
      const key = await uploadPackagePlan(packageId, blob);
      if (!live.current) return;
      const { width, height } = page;
      done.current({ key, name: f.name.slice(0, 300), page: no, ...(picture ? { picture } : {}), width, height, crop: { x: 0, y: 0, width, height }, mmPerUnit: page.printedMm ?? GUESSED_MM_PER_UNIT, unscaled: true, unlocked: true, room: [] }, blob, !f.isPdf);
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
      {pages ? <Pages file={file} picked={null} onPick={(no) => void land(file, no)} /> : <div className="fp-wait">{!error && <Waiting>{landing ? (file && !file.isPdf ? "Putting the picture on the sheet" : "Putting the page on the sheet") : "Opening the file"}</Waiting>}</div>}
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
