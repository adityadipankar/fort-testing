import { useCallback, useEffect, useRef, useState } from "react";
import type { OptionSummary, ProjectTree } from "@signal/client";
import { productLookup } from "@signal/core";
import { proposalHtml, type ProposalOrientation } from "@signal/report";
import { api } from "../api";
import { STATUS_LABEL } from "../pages/OptionPage";
import { useSession } from "../session";
import { Icon } from "./Icon";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

let openProposal: ((projectId: string) => void) | null = null;
/** Open the Generate proposal dialog for a project (gallery header, project card menu). */
export function generateProposal(projectId: string) {
  openProposal?.(projectId);
}

/** Mount once (in App): renders the proposal dialog when something asks for it. */
export function ProposalHost() {
  const [projectId, setProjectId] = useState<string | null>(null);
  useEffect(() => {
    openProposal = setProjectId;
    return () => {
      openProposal = null;
    };
  }, []);
  const close = useCallback(() => setProjectId(null), []);
  return projectId ? <ProposalDialog projectId={projectId} onClose={close} /> : null;
}

/** The flowmap a proposal shows for a room by default: the approved one, else the latest edited. */
function defaultFlowmap(options: OptionSummary[]): OptionSummary | undefined {
  const approved = options.filter((o) => o.status === "approved");
  const pool = approved.length ? approved : options;
  return [...pool].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

/**
 * Print an HTML document from a hidden frame, so the browser's print dialog
 * opens on it with "Save as PDF"; the document's title is the suggested file name.
 */
export function printHtml(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.className = "print-frame";
    frame.setAttribute("aria-hidden", "true");
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      frame.remove();
      return reject(new Error("no frame"));
    }
    doc.open();
    doc.write(html);
    doc.close();
    const go = async () => {
      await doc.fonts?.ready.catch(() => undefined);
      // The parent's title names the saved file in some browsers; use the proposal's for the print.
      const title = document.title;
      document.title = doc.title;
      win.focus();
      win.print();
      document.title = title;
      // Printing blocks until the dialog closes in most browsers; remove the frame a little later.
      setTimeout(() => frame.remove(), 1000);
      resolve();
    };
    if (doc.readyState === "complete") void go();
    else win.addEventListener("load", () => void go(), { once: true });
  });
}

/**
 * Generate a proposal for a project: the sketch of each room, its flowmaps and
 * their bills of materials, as an A4 PDF in landscape or portrait.
 */
function ProposalDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const session = useSession();
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [error, setError] = useState("");
  const [orientation, setOrientation] = useState<ProposalOrientation>("landscape");
  const [include, setInclude] = useState({ sketch: true, flowmap: true, bom: true });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.project(projectId).then(
      (t) => {
        setTree(t);
        setPicked(new Set(t.rooms.map((r) => defaultFlowmap(r.options)?.id).filter((id): id is string => !!id)));
      },
      () => setError("Couldn't load the project. Check the connection and try again."),
    );
  }, [projectId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const needsFlowmaps = include.flowmap || include.bom;
  const rooms = tree?.rooms ?? [];
  // A room is in the proposal when its sketch is (and has something drawn), or when one of its flowmaps is picked.
  const drawn = (r: (typeof rooms)[number]) => r.areaCount > 0 || r.objectCount > 0;
  const inRooms = rooms.filter((r) => (include.sketch && drawn(r)) || (needsFlowmaps && r.options.some((o) => picked.has(o.id))));
  const nothing = !inRooms.length || (!include.sketch && !include.flowmap && !include.bom);

  const generate = async () => {
    if (!tree) return;
    setBusy(true);
    setError("");
    try {
      const [products, roomData] = await Promise.all([
        api.products().catch(() => []),
        Promise.all(
          inRooms.map(async (r) => ({
            room: await api.room(r.id),
            flowmaps: needsFlowmaps ? await Promise.all(r.options.filter((o) => picked.has(o.id)).map((o) => api.option(o.id))) : [],
          })),
        ),
      ]);
      const html = proposalHtml({
        companyName: session?.team.name,
        preparedBy: session?.user.name,
        project: { name: tree.name, client: tree.client, site: tree.site, description: tree.description },
        rooms: roomData.map(({ room, flowmaps }) => ({
          name: room.name,
          code: room.code,
          description: room.description,
          sketchRev: room.sketchRev,
          survey: room.survey,
          flowmaps: flowmaps.map((o) => ({ name: o.name, status: STATUS_LABEL[o.status], version: o.version, design: o.design })),
        })),
        lookup: productLookup(products),
        pricing: tree.resolvedPricing,
        orientation,
        include,
        units: "css",
      });
      await printHtml(html);
      void api.exported("project", projectId, "pdf", "proposal");
      onClose();
    } catch {
      setError("Couldn't build the proposal. Check the connection and try again.");
      toast("Couldn't build the proposal.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="proposal-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="proposal-title" className="text-h4 ellipsis">
              Generate proposal
            </h2>
            <span className="muted text-caption">
              {tree ? `${tree.name}: sketches, flowmaps and bills of materials as one PDF.` : "Sketches, flowmaps and bills of materials as one PDF."}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {!tree ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            <div className="proposal-row">
              <span className="proposal-label">Page</span>
              <div className="seg" role="radiogroup" aria-label="Page orientation">
                {(["landscape", "portrait"] as const).map((o) => (
                  <button key={o} type="button" role="radio" aria-checked={orientation === o} className={orientation === o ? "on" : ""} onClick={() => setOrientation(o)}>
                    <span className={`page-glyph ${o}`} aria-hidden />
                    {o === "landscape" ? "A4 landscape" : "A4 portrait"}
                  </button>
                ))}
              </div>
            </div>

            <div className="proposal-row">
              <span className="proposal-label">Include</span>
              <div className="proposal-checks">
                {(
                  [
                    ["sketch", "Sketches"],
                    ["flowmap", "Flowmaps"],
                    ["bom", "Bills of materials"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="check-label">
                    <input type="checkbox" checked={include[k]} onChange={(e) => setInclude((c) => ({ ...c, [k]: e.target.checked }))} />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {needsFlowmaps && (
              <div className="proposal-rooms">
                <div className="share-section-label">Flowmaps to include</div>
                {rooms.length === 0 && <div className="muted">This project has no rooms yet.</div>}
                {rooms.map((r) => (
                  <div key={r.id} className="proposal-room">
                    <div className="proposal-room-name ellipsis">
                      {r.name}
                      {r.code && <span className="faint"> · {r.code}</span>}
                    </div>
                    {r.options.length === 0 ? (
                      <span className="muted text-caption">{include.sketch && drawn(r) ? "No flowmaps yet, sketch only" : "Nothing to include yet"}</span>
                    ) : (
                      r.options.map((o) => (
                        <label key={o.id} className="check-label">
                          <input type="checkbox" checked={picked.has(o.id)} onChange={() => toggle(o.id)} />
                          <span className="ellipsis">{o.name}</span>
                          <span className={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span>
                        </label>
                      ))
                    )}
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <div className="proposal-foot">
              <span className="muted text-caption grow">Choose "Save as PDF" in the print dialog to download it.</span>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn primary" disabled={busy || nothing} onClick={() => void generate()}>
                <Icon name="pdf" size="sm" /> {busy ? "Building…" : "Download PDF"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
