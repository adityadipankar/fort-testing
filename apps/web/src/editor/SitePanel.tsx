import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { diffSketch, getObjectType, type DeviceObject, type RoomDesign } from "@signal/core";
import type { OptionSite } from "@signal/client";
import { sketchSvg } from "@signal/report";
import { api } from "../api";
import { linkProps } from "../router";
import { Icon } from "../ui/Icon";
import { ObjectIcon } from "../ui/ObjectIcon";
import { toast } from "../ui/Toast";

/**
 * The Site panel in the flowmap editor: the room's sketch as it was when this
 * flowmap was based on it, read-only, for reference while designing. When the
 * surveyor has submitted a newer version it says so and lists what changed;
 * the engineer carries over what they need by hand, then marks it reviewed.
 */
export function SitePanel({ optionId, onClose, onSite, canEdit = true }: { optionId: string; onClose: () => void; onSite?: (s: OptionSite) => void; canEdit?: boolean }) {
  const [site, setSite] = useState<OptionSite | null>(null);
  const [failed, setFailed] = useState(false);
  const [showing, setShowing] = useState<"base" | "latest">("base");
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

  const outdated = !!site && site.latestRev > (site.basedOnRev ?? 0);
  const shown: RoomDesign | null = site ? (showing === "latest" && site.latest ? site.latest.survey : (site.base?.survey ?? site.draft ?? site.latest?.survey ?? null)) : null;
  const changes = useMemo(() => (site?.base && site.latest && outdated ? diffSketch(site.base.survey, site.latest.survey) : []), [site, outdated]);

  const markReviewed = () =>
    site &&
    api.markReviewed(optionId, site.latestRev).then(
      () => {
        toast(`This flowmap is now based on sketch v${site.latestRev}`);
        setShowing("base");
        setChangesOpen(false);
        void load();
      },
      () => toast("Couldn't save that. Check the connection and try again."),
    );

  return (
    <aside className="panel right site-panel" aria-label="Sketch">
      <div className="panel-head">
        <Icon name="sketch" size="sm" />
        <span className="grow">Sketch</span>
        <button className="icon-btn" onClick={onClose} title="Close the sketch panel" aria-label="Close the sketch panel">
          <Icon name="close" size="sm" />
        </button>
      </div>
      {failed ? (
        <div className="site-body muted">Couldn't load the site sketch. Reopen the panel to try again.</div>
      ) : !site ? (
        <div className="site-body muted">Loading…</div>
      ) : (
        <div className="site-body">
          <div className="site-title">
            <strong className="ellipsis">{site.sketchName || "Sketch"}</strong>
            <span className="muted text-caption">
              {site.roomName} ·{" "}
              {site.basedOnRev ? `This flowmap is based on v${site.basedOnRev}` : "Based on a draft sketch that was never submitted"}
            </span>
          </div>

          {outdated && (
            <div className="site-notice" role="status">
              <div className="row">
                <Icon name="info" size="sm" />
                <strong className="grow">
                  {site.base ? `Survey updated to v${site.latestRev}` : `Sketch submitted as v${site.latestRev} since this flowmap was started`}
                </strong>
              </div>
              <p className="muted text-caption">The flowmap doesn't change on its own. Carry over what you need, then mark it reviewed.</p>
              <div className="row site-actions">
                {site.base && (
                  <button className="btn small" onClick={() => setChangesOpen((o) => !o)} aria-expanded={changesOpen}>
                    {changesOpen ? "Hide changes" : "See what changed"}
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
                      <button type="button" className="link-btn" disabled={c.subject !== "object" || !site.latest?.survey.objects.some((o) => o.id === c.id)} onClick={() => (setShowing("latest"), setPicked(c.id ?? null))}>
                        <span className="chg-mark" aria-hidden>{c.kind === "added" ? "+" : c.kind === "removed" ? "−" : "~"}</span>
                        {c.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {outdated && (
            <div className="seg site-versions" role="group" aria-label="Sketch version">
              <button className={showing === "base" ? "on" : ""} onClick={() => setShowing("base")}>
                {site.basedOnRev ? `v${site.basedOnRev} · this flowmap` : "Draft · this flowmap"}
              </button>
              <button className={showing === "latest" ? "on" : ""} onClick={() => setShowing("latest")}>
                v{site.latestRev} · latest
              </button>
            </div>
          )}

          {shown && <SiteSketch design={shown} picked={picked} onPick={setPicked} />}

          <a className="btn site-edit" {...linkProps(`/rooms/${site.roomId}/survey`)} title="Open the survey. Changes there make a new sketch version when submitted.">
            <Icon name="pencil" size="sm" /> Edit sketch
          </a>
        </div>
      )}
    </aside>
  );
}

/** The drawing (click a marker for its details) and the areas with their objects. */
function SiteSketch({ design, picked, onPick }: { design: RoomDesign; picked: string | null; onPick: (id: string | null) => void }) {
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
              <SiteObject key={o.id} object={o} open={picked === o.id} onToggle={() => onPick(picked === o.id ? null : o.id)} />
            ))}
          </section>
        ))}
        {loose.length > 0 && (
          <section>
            <div className="site-area-name">In the room</div>
            {loose.map((o) => (
              <SiteObject key={o.id} object={o} open={picked === o.id} onToggle={() => onPick(picked === o.id ? null : o.id)} />
            ))}
          </section>
        )}
        {design.areas.length === 0 && loose.length === 0 && <div className="muted text-caption">The surveyor hasn't added areas or objects.</div>}
      </div>
    </>
  );
}

const MOUNT: Record<string, string> = { wall: "Wall", ceiling: "Ceiling", floor: "Floor", table: "Table", rack: "Rack", other: "Other" };

function SiteObject({ object: o, open, onToggle }: { object: DeviceObject; open: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);
  const photos = o.media.filter((m) => m.kind === "photo");
  const shown = photos.filter((m) => m.uploaded && /^(https?:|\/)/.test(m.uri));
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
          {shown.length > 0 && (
            <div className="site-photos">
              {shown.map((m) => (
                <a key={m.id} href={m.uri} target="_blank" rel="noreferrer" title={m.name || "Photo"}>
                  <img src={m.uri} alt={m.name || `Photo of ${o.name}`} />
                </a>
              ))}
            </div>
          )}
          {photos.length > shown.length && <div className="faint">{photos.length - shown.length} photo(s) not uploaded from the phone yet</div>}
          {!o.notes && !o.mount && o.heightAffMm === undefined && o.media.length === 0 && <div className="faint">No details recorded.</div>}
        </div>
      )}
    </div>
  );
}
