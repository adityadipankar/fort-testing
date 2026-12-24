import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applySketchHeights, diffSketch, getObjectType, sketchHeights, type DeviceObject, type RoomDesign } from "@signal/core";
import type { OptionSite } from "@signal/client";
import { sketchSvg } from "@signal/report";
import { api } from "../api";
import { linkProps } from "../router";
import { Icon } from "../ui/Icon";
import { ObjectIcon } from "../ui/ObjectIcon";
import { SurveyMedia } from "../ui/SurveyMedia";
import { toast } from "../ui/Toast";

/**
 * The Site panel in the flowmap editor: the room's sketch as it was when this
 * flowmap was made from it (the version kept then), read-only, for reference
 * while designing. When the sketch has changed since, it says so and lists what
 * changed; the engineer carries over what they need by hand, then marks it
 * reviewed, which bases the flowmap on the sketch as it is now.
 */
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function SitePanel({ optionId, design, apply, onClose, onSite, canEdit = true, embedded = false }: { optionId: string; /** The flowmap, and how to change it when it can be: a height measured since is brought in from here. */ design?: RoomDesign; apply?: (d: RoomDesign) => void; onClose?: () => void; onSite?: (s: OptionSite) => void; canEdit?: boolean; /** Shown as a tab of the right panel: no heading of its own. */ embedded?: boolean }) {
  const [site, setSite] = useState<OptionSite | null>(null);
  const [failed, setFailed] = useState(false);
  const [showing, setShowing] = useState<"base" | "now">("base");
  const [changesOpen, setChangesOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api.optionSite(optionId).then(
        (s) => (setSite(s), onSite?.(s)),
        () => setFailed(true),
      ),
    [optionId, onSite],
  );
  useEffect(() => void load(), [load]);

  // The sketch as it is now: the live sketch when it changed, else its newest version.
  const now: RoomDesign | null = site ? (site.current ?? site.draft ?? site.latest?.survey ?? null) : null;
  // A flowmap made before versions were kept has no base: offer to tie it to the sketch as it is.
  const outdated = !!site && (site.base ? site.changed : true);
  const shown: RoomDesign | null = site ? (showing === "now" || !site.base ? now : site.base.survey) : null;
  const changes = useMemo(() => (site?.base && now && outdated ? diffSketch(site.base.survey, now) : []), [site, now, outdated]);

  const measured = useMemo(() => (design && site?.base && now && outdated ? sketchHeights(design, site.base.survey, now) : undefined), [design, site, now, outdated]);

  const markReviewed = () =>
    site &&
    api.markReviewed(optionId).then(
      (o) => {
        toast(`This flowmap is now based on sketch v${o.basedOnRev ?? site.latestRev}`);
        setShowing("base");
        setChangesOpen(false);
        void load();
      },
      () => toast("Couldn't save that. Check the connection and try again."),
    );

  return (
    <aside className={`panel site-panel${embedded ? " site-tab" : " right"}`} aria-label="Sketch">
      {!embedded && (
      <div className="panel-head">
        <Icon name="sketch" size="sm" />
        <span className="grow">Sketch</span>
        <button className="icon-btn" onClick={onClose} title="Close the sketch panel" aria-label="Close the sketch panel">
          <Icon name="close" size="sm" />
        </button>
      </div>
      )}
      {failed ? (
        <div className="site-body muted">Couldn't load the site sketch. Reopen the panel to try again.</div>
      ) : !site ? (
        <div className="site-body muted">Loading…</div>
      ) : (
        <div className="site-body">
          <div className="site-title">
            <strong className="ellipsis">{site.sketchName || "Sketch"}</strong>
            <span className="muted text-caption">
              {site.base ? `Made from v${site.base.rev} · ${fmtDate(site.base.submittedAt)}` : `${site.roomName} · not tied to a sketch version`}
            </span>
          </div>

          {outdated && (
            <div className="site-notice" role="status">
              <div className="row">
                <Icon name="info" size="sm" />
                <strong className="grow">
                  {site.base ? "The sketch has changed since" : "Made before sketch versions were kept"}
                </strong>
              </div>
              <p className="muted text-caption">
                The flowmap doesn't change on its own. Carry over what you need, then mark it reviewed to base it on the sketch as it is now.
              </p>
              <div className="row site-actions">
                {site.base && (
                  <button className="btn small" onClick={() => setChangesOpen((o) => !o)} aria-expanded={changesOpen}>
                    {changesOpen ? "Hide changes" : "See what changed"}
                  </button>
                )}
                {apply && design && !!measured?.count && (
                  <button
                    className="btn small"
                    title="Heights measured on the sketch since replace the ones on this flowmap"
                    onClick={() => {
                      apply(applySketchHeights(design, measured));
                      toast(measured.count === 1 ? "1 height updated from the sketch" : `${measured.count} heights updated from the sketch`);
                    }}
                  >
                    Update {measured.count === 1 ? "1 height" : `${measured.count} heights`}
                  </button>
                )}
                {canEdit && (
                  <button className="btn small" onClick={() => void markReviewed()}>
                    <Icon name="check" size="sm" /> Mark as reviewed
                  </button>
                )}
              </div>
              {changesOpen && (
                <ul className="site-changes">
                  {changes.length === 0 && <li className="muted">Nothing a flowmap uses changed.</li>}
                  {changes.map((c, i) => (
                    <li key={i} className={`chg ${c.kind}`}>
                      <button type="button" className="link-btn" disabled={c.subject !== "object" || !now?.objects.some((o) => o.id === c.id)} onClick={() => (setShowing("now"), setPicked(c.id ?? null))}>
                        <span className="chg-mark" aria-hidden>{c.kind === "added" ? "+" : c.kind === "removed" ? "−" : "~"}</span>
                        {c.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {outdated && site.base && (
            <div className="seg site-versions" role="group" aria-label="Sketch version">
              <button className={showing === "base" ? "on" : ""} onClick={() => setShowing("base")}>
                v{site.base.rev} · this flowmap
              </button>
              <button className={showing === "now" ? "on" : ""} onClick={() => setShowing("now")}>
                Now
              </button>
            </div>
          )}

          {shown && <SiteSketch optionId={optionId} design={shown} picked={picked} onPick={setPicked} />}

          <a className="btn site-edit" {...linkProps(`/rooms/${site.roomId}/survey`)} title="Open the sketch. A new version is kept when a flowmap is made from it or marked reviewed.">
            <Icon name="pencil" size="sm" /> Edit sketch
          </a>
        </div>
      )}
    </aside>
  );
}

/** The drawing (click a marker for its details) and the areas with their objects. */
function SiteSketch({ optionId, design, picked, onPick }: { optionId: string; design: RoomDesign; picked: string | null; onPick: (id: string | null) => void }) {
  const svg = useMemo(() => sketchSvg(design, { width: 560, height: 380 }), [design]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelectorAll<SVGGElement>(".sv-obj").forEach((g) => g.classList.toggle("on", g.dataset.id === picked));
  }, [picked, svg]);
  const objects = design.objects.filter((o) => o.placement.kind !== "rack");
  const inArea = (id: string) => objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === id);
  const loose = objects.filter((o) => o.placement.kind !== "area");
  return (
    <>
      {design.sketch.shapes.length === 0 ? (
        <div className="empty">No drawing in this sketch.</div>
      ) : (
        <div
          ref={box}
          className="site-drawing"
          onClick={(e) => onPick((e.target as Element).closest<SVGGElement>(".sv-obj")?.dataset.id ?? null)}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      <div className="site-areas">
        {design.areas.map((a) => (
          <section key={a.id}>
            <div className="site-area-name">
              <Icon name="area" size="xs" /> {a.name}
              <span className="faint text-caption">{inArea(a.id).length}</span>
            </div>
            {a.notes && <p className="muted text-caption site-notes">{a.notes}</p>}
            {inArea(a.id).map((o) => (
              <SiteObject key={o.id} optionId={optionId} object={o} open={picked === o.id} onToggle={() => onPick(picked === o.id ? null : o.id)} />
            ))}
          </section>
        ))}
        {loose.length > 0 && (
          <section>
            <div className="site-area-name">In the room</div>
            {loose.map((o) => (
              <SiteObject key={o.id} optionId={optionId} object={o} open={picked === o.id} onToggle={() => onPick(picked === o.id ? null : o.id)} />
            ))}
          </section>
        )}
        {design.areas.length === 0 && loose.length === 0 && <div className="muted text-caption">The surveyor hasn't added areas or objects.</div>}
      </div>
    </>
  );
}

const MOUNT: Record<string, string> = { wall: "Wall", ceiling: "Ceiling", floor: "Floor", table: "Table", rack: "Rack", other: "Other" };

function SiteObject({ optionId, object: o, open, onToggle }: { optionId: string; object: DeviceObject; open: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);
  return (
    <div ref={ref} className={`site-obj${open ? " on" : ""}`}>
      <button type="button" className="site-obj-row" onClick={onToggle} aria-expanded={open}>
        <ObjectIcon object={o} size="xs" />
        <span className="mono faint text-caption">{o.ref}</span>
        <span className="grow ellipsis">{o.name}</span>
        {o.media.length > 0 && <span className="faint text-caption">{o.media.length} media</span>}
      </button>
      {open && (
        <div className="site-obj-detail text-caption">
          <div>
            <span className="faint">Type</span> {getObjectType(o.objectType)?.label ?? o.objectType}
          </div>
          {o.mount && (
            <div>
              <span className="faint">Mount</span> {MOUNT[o.mount] ?? o.mount}
            </div>
          )}
          {o.heightAffMm !== undefined && (
            <div>
              <span className="faint">Height above floor</span> {o.heightAffMm} mm
            </div>
          )}
          {o.notes && <p>{o.notes}</p>}
          <SurveyMedia on="options" id={optionId} media={o.media} objectName={o.name} />
          {!o.notes && !o.mount && o.heightAffMm === undefined && o.media.length === 0 && <div className="faint">No details recorded.</div>}
        </div>
      )}
    </div>
  );
}
