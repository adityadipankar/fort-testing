import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BillingInfo, BomSheetSummary, OptionSummary, ProjectTree, RoomSummary } from "@signal/client";
import { linkedBomsOf } from "@signal/client";
import { defaultFlowmapOf, PAPER_SIZE_IDS, PAPER_SIZES, PLANS, type PaperSize } from "@signal/core";
import { Select } from "../ui/Select";
import { api, isPlanLimit } from "../api";
import { linkProps, navigate } from "../router";
import { Icon, type IconName } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

let open: ((projectId: string) => void) | null = null;

/** Start a proposal for a project: pick its sketches, flowmaps and BOMs, then open it to edit. */
export function newProposal(projectId: string): void {
  open?.(projectId);
}

/** Mount once (in App): renders the picker when something asks for it. */
export function NewProposalHost() {
  const [projectId, setProjectId] = useState<string | null>(null);
  useEffect(() => {
    open = setProjectId;
    return () => void (open = null);
  }, []);
  const close = useCallback(() => setProjectId(null), []);
  return projectId ? <NewProposalDialog key={projectId} projectId={projectId} onClose={close} /> : null;
}

const STATUS: Record<OptionSummary["status"], string> = { mapping: "Mapping", bom_review: "BOM review", approved: "Approved" };
const hasSketch = (r: RoomSummary) => r.areaCount > 0 || r.objectCount > 0;
/** A flowmap's linked BOMs as keys: b:<flowmap> for its first, b:<flowmap>/<bom> for the others. */
const bomKeys = (o: OptionSummary) => linkedBomsOf(o).map((b) => ({ ...b, key: `b:${o.id}${b.id ? `/${b.id}` : ""}` }));
/** Everything a room offers, as selection keys: s:<room> for its sketch, f:/b:<flowmap> for a flowmap and its BOM (when it has one). */
const keysOf = (r: RoomSummary) => [...(hasSketch(r) ? [`s:${r.id}`] : []), ...r.options.flatMap((o) => [`f:${o.id}`, ...bomKeys(o).map((b) => b.key)])];

/** The usual start: each drawn sketch, and each room's approved (else latest) flowmap with its BOM. */
function defaults(tree: ProjectTree): Set<string> {
  const on = new Set<string>();
  for (const r of tree.rooms) {
    if (hasSketch(r)) on.add(`s:${r.id}`);
    const pick = defaultFlowmapOf(r.options.map((o) => ({ ...o, approved: o.status === "approved" })));
    if (pick) on.add(`f:${pick.id}`);
    // Its first BOM: the others are different takes on the same flowmap.
    const bom = pick && bomKeys(pick)[0];
    if (bom) on.add(bom.key);
  }
  return on;
}

function Check({ label, icon, checked, mixed, onChange, hint, className }: { label: string; icon: IconName; checked: boolean; mixed?: boolean; onChange: (on: boolean) => void; hint?: string; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => void (ref.current && (ref.current.indeterminate = !!mixed)), [mixed]);
  return (
    <label className={`check-label ${className ?? ""}`}>
      <input ref={ref} type="checkbox" checked={checked} aria-checked={mixed ? "mixed" : checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="np-icon" aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      <span className="ellipsis">{label}</span>
      {hint && <span className="muted text-caption ellipsis">{hint}</span>}
    </label>
  );
}

function NewProposalDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [sheets, setSheets] = useState<BomSheetSummary[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [pages, setPages] = useState({ contents: true, investment: true, acceptance: true });
  const [paper, setPaper] = useState<PaperSize>("A4");
  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");

  // The plan's monthly proposal allowance, so the limit shows before Create rather than after.
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  useEffect(() => void api.billing().then(setBilling, () => undefined), []);
  const allowance = proposalAllowance(billing);

  useEffect(() => {
    Promise.all([api.project(projectId), api.bomSheets(projectId).catch(() => [] as BomSheetSummary[])]).then(
      ([t, list]) => (setSheets(list), setTree(t), setOn(defaults(t))),
      () => setError("Couldn't load the project. Check the connection and try again."),
    );
  }, [projectId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sheetKeys = useMemo(() => sheets.map((sh) => `h:${sh.id}`), [sheets]);
  const all = useMemo(() => [...(tree?.rooms.flatMap(keysOf) ?? []), ...sheetKeys], [tree, sheetKeys]);
  const set = (keys: string[], value: boolean) =>
    setOn((prev) => {
      const next = new Set(prev);
      for (const k of keys) value ? next.add(k) : next.delete(k);
      return next;
    });
  const picked = all.filter((k) => on.has(k)).length;
  const pageCount = Object.values(pages).filter(Boolean).length;

  const create = () => {
    const ids = (prefix: string) => [...on].filter((k) => k.startsWith(prefix)).map((k) => k.slice(2));
    setBusy(true);
    api.createProposal(projectId, { paper, orientation, include: { sketches: ids("s:"), flowmaps: ids("f:"), boms: ids("b:"), sheets: ids("h:"), ...pages } }).then(
      (p) => (onClose(), navigate(`/proposals/${p.id}`)),
      (e) => (setBusy(false), isPlanLimit(e) ? api.billing().then(setBilling, () => undefined) : toast("Couldn't start a proposal. Check the connection and try again.")),
    );
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="np-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="np-title" className="text-h4 ellipsis">
              New proposal
            </h2>
            <span className="muted text-caption">Pick what goes in. You can add, remove and reorder pages afterwards.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {!tree ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            <div className="np-page">
              <span className="text-label">Page</span>
              <Select value={paper} aria-label="Paper size" onChange={(e) => setPaper(e.target.value as PaperSize)}>
                {PAPER_SIZE_IDS.map((p) => (
                  <option key={p} value={p}>
                    {PAPER_SIZES[p].label}
                  </option>
                ))}
              </Select>
              <div className="seg" role="radiogroup" aria-label="Orientation">
                {(["landscape", "portrait"] as const).map((o) => (
                  <button key={o} type="button" role="radio" aria-checked={orientation === o} className={orientation === o ? "on" : ""} onClick={() => setOrientation(o)}>
                    <span className={`page-glyph ${o}`} aria-hidden="true" />
                    {o === "landscape" ? "Landscape" : "Portrait"}
                  </button>
                ))}
              </div>
            </div>
            <div className="np-bar">
              <span className="text-label grow">Rooms</span>
              <button type="button" className="btn ghost small" disabled={picked === all.length} onClick={() => set(all, true)}>
                Select all
              </button>
              <button type="button" className="btn ghost small" disabled={picked === 0} onClick={() => set(all, false)}>
                Clear
              </button>
            </div>
            {tree.rooms.length === 0 ? (
              <div className="muted">This project has no rooms yet.</div>
            ) : (
              <ul className="proposal-rooms np-rooms" aria-label="Rooms">
                {tree.rooms.map((r) => {
                  const keys = keysOf(r);
                  const n = keys.filter((k) => on.has(k)).length;
                  return (
                    <li key={r.id} className="proposal-room">
                      {keys.length ? (
                        <Check className="proposal-room-name" icon="area" label={r.name} checked={n === keys.length} mixed={n > 0 && n < keys.length} onChange={(v) => set(keys, v)} />
                      ) : (
                        <span className="proposal-room-name np-plain">
                          <span className="np-icon" aria-hidden="true">
                            <Icon name="area" size="sm" />
                          </span>
                          {r.name}
                        </span>
                      )}
                      <div className="np-items">
                        {hasSketch(r) && <Check icon="sketch" label="Sketch" checked={on.has(`s:${r.id}`)} onChange={(v) => set([`s:${r.id}`], v)} />}
                        {r.options.map((o) => (
                          <div key={o.id} className="np-flowmap">
                            {/* A flowmap's BOM follows it, and can still be left out on its own. A flowmap with no BOM offers none. */}
                            <Check
                              icon="flow"
                              label={o.name}
                              hint={`Flowmap · ${STATUS[o.status]} · v${o.version}${bomKeys(o).length ? "" : " · No BOM yet"}`}
                              checked={on.has(`f:${o.id}`)}
                              onChange={(v) => set([`f:${o.id}`, ...bomKeys(o).slice(0, v ? 1 : undefined).map((b) => b.key)], v)}
                            />
                            {bomKeys(o).map((b) => (
                              <Check key={b.key} className="np-bom" icon="bom" label={b.name} hint="Bill of materials" checked={on.has(b.key)} onChange={(v) => set([b.key], v)} />
                            ))}
                          </div>
                        ))}
                        {!keys.length && <span className="muted text-caption np-none">Nothing drawn yet</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {sheets.length > 0 && (
              <div className="np-pages">
                <span className="text-label">BOM sheets</span>
                <div className="proposal-checks">
                  {sheets.map((sh) => (
                    <Check key={sh.id} icon="bom" label={sh.name} hint={`${sh.lineCount} ${sh.lineCount === 1 ? "line" : "lines"}`} checked={on.has(`h:${sh.id}`)} onChange={(v) => set([`h:${sh.id}`], v)} />
                  ))}
                </div>
              </div>
            )}
            <div className="np-pages">
              <span className="text-label">Also include</span>
              <div className="proposal-checks">
                <Check icon="list" label="Contents & Summary" checked={pages.contents} onChange={(v) => setPages({ ...pages, contents: v })} />
                <Check icon="coins" label="Investment" checked={pages.investment} onChange={(v) => setPages({ ...pages, investment: v })} />
                <Check icon="pen" label="Acceptance" checked={pages.acceptance} onChange={(v) => setPages({ ...pages, acceptance: v })} />
              </div>
            </div>
          </>
        )}

        <div className="proposal-foot">
          <span className="muted text-caption grow" aria-live="polite">
            {allowance && allowance.left === 0 ? (
              <>
                You've started all {allowance.limit} of this month's proposals on the {allowance.plan} plan. Open or edit the ones you have,{" "}
                <a className="link-btn" {...linkProps("/billing")} onClick={(e) => (e.preventDefault(), onClose(), navigate("/billing"))}>
                  upgrade
                </a>{" "}
                for unlimited proposals, or start one from {allowance.resets}.
              </>
            ) : (
              <>
                {tree ? `${picked} of ${all.length} selected` : ""}
                {allowance && ` · ${allowance.left} of ${allowance.limit} proposals left this month`}
              </>
            )}
          </span>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!tree || busy || picked + pageCount === 0 || allowance?.left === 0} onClick={create}>
            {busy ? "Creating…" : "Create proposal"}
          </button>
        </div>
      </div>
    </div>
  );
}

const RESET_DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", timeZone: "UTC" });

/** The plan's monthly proposal allowance, or null when it has none (paid plans, or limits off). */
function proposalAllowance(b: BillingInfo | null): { limit: number; left: number; plan: string; resets: string } | null {
  const limit = b?.limits.proposalsPerMonth;
  if (!b || limit == null) return null;
  return {
    limit,
    left: Math.max(0, limit - (b.usage.proposalsThisMonth ?? 0)),
    plan: PLANS[b.effective].name,
    resets: b.proposalsResetAt ? RESET_DAY.format(new Date(b.proposalsResetAt)) : "the 1st",
  };
}
