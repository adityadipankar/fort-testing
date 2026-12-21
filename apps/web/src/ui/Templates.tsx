import { useEffect, useRef, useState } from "react";
import { STARTER_TEMPLATES, type StarterTemplate } from "@signal/core";
import type { RoomTemplate } from "@signal/client";
import { api } from "../api";
import { Icon } from "./Icon";
import { useExitAnimation } from "./useExitAnimation";

/**
 * Starter templates: the 12 built-in flowmaps (one per built-in cover
 * picture) and the team's own saved rooms, shown as picture cards to start
 * a project, a room or a flowmap from.
 */

/** Where a built-in template's picture is served (apps/web/public/proposal-covers). */
export const templateImage = (t: StarterTemplate) => `/proposal-covers/${t.cover}.webp`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const starterSub = (t: StarterTemplate) => `${plural(t.deviceCount, "device")} · ${plural(t.cableCount, "cable")}${t.rackU ? ` · ${t.rackU}U rack` : ""}`;

/** One built-in template: its picture, name and what it holds (like Figma's community cards). */
export function StarterCard({ t, onPick, disabled }: { t: StarterTemplate; onPick: (t: StarterTemplate) => void; disabled?: boolean }) {
  return (
    <button type="button" className="template-card" title={t.description} disabled={disabled} onClick={() => onPick(t)}>
      <img src={templateImage(t)} alt="" loading="lazy" draggable={false} />
      <span className="template-card-text">
        <span className="template-card-name ellipsis">{t.name}</span>
        <span className="template-card-sub ellipsis">{starterSub(t)}</span>
      </span>
    </button>
  );
}

const HIDE_KEY = "rigg.templates.hidden";

/**
 * The dashboard's top panel: as many built-in templates as fit in one row,
 * then "See all templates". Picking one starts a project from it. It can be hidden (kept
 * per browser); the header's Templates button still opens them all.
 */
export function TemplateStrip({ onPick, onSeeAll, busy }: { onPick: (t: StarterTemplate) => void; onSeeAll: () => void; busy: boolean }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === "1");
  if (hidden) return null;
  const hide = () => {
    localStorage.setItem(HIDE_KEY, "1");
    setHidden(true);
  };
  return (
    <section className="template-strip" aria-labelledby="template-strip-title">
      <div className="template-strip-head">
        <h2 id="template-strip-title" className="text-body-sm w-semibold grow">
          Start a flowmap from a template
        </h2>
        <button type="button" className="icon-btn" title="Hide templates (From Template still opens them)" aria-label="Hide templates" onClick={hide}>
          <Icon name="close" />
        </button>
      </div>
      <div className="template-row">
        <div className="template-fit">
          {STARTER_TEMPLATES.map((t) => (
            <StarterCard key={t.id} t={t} onPick={onPick} disabled={busy} />
          ))}
        </div>
        <button type="button" className="template-more" onClick={onSeeAll}>
          <span className="template-more-pics" aria-hidden="true">
            {STARTER_TEMPLATES.slice(-4).map((t) => (
              <img key={t.id} src={templateImage(t)} alt="" loading="lazy" draggable={false} />
            ))}
          </span>
          <span className="template-more-label">See all templates</span>
        </button>
      </div>
    </section>
  );
}

/** What a picked template means to the page that opened the dialog. */
export type TemplatePick = { kind: "blank" } | { kind: "starter"; id: string; name: string } | { kind: "team"; id: string; name: string };

/**
 * Every template in one dialog: an optional Blank start, the built-in
 * templates with their pictures, then the team's own templates. With
 * `nameLabel` it also asks for a name, used for whatever is made.
 */
export function TemplatesDialog({
  title,
  note,
  nameLabel,
  name: initialName = "",
  blank,
  canDeleteTeam,
  onDeleteTeam,
  onPick,
  onClose,
}: {
  title: string;
  note?: string;
  nameLabel?: string;
  name?: string;
  /** Offer a Blank start first, e.g. a flowmap from the room's sketch. */
  blank?: { label: string; sub: string };
  canDeleteTeam?: (t: RoomTemplate) => boolean;
  onDeleteTeam?: (t: RoomTemplate) => Promise<boolean>;
  onPick: (pick: TemplatePick, name: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const needsName = !!nameLabel && !name.trim();
  const pick = async (p: TemplatePick) => {
    if (needsName || busy) return;
    setBusy(true);
    try {
      await onPick(p, name.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal templates-modal" role="dialog" aria-modal="true" aria-labelledby="templates-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="templates-title" className="text-h4 ellipsis">
              {title}
            </h2>
            {note && <span className="muted text-caption">{note}</span>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {nameLabel && (
          <label className="templates-name">
            <span className="muted text-caption">{nameLabel}</span>
            <input className="input" value={name} maxLength={200} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <TemplateGallery blank={blank} disabled={needsName || busy} canDeleteTeam={canDeleteTeam} onDeleteTeam={onDeleteTeam} onPick={(p) => void pick(p)} />
      </div>
    </div>
  );
}

/**
 * The templates themselves: an optional Blank start, the built-in templates
 * with their pictures, then the team's own (deletable by whoever may). Shared
 * by the dialogs and the dashboard's Templates page.
 */
export function TemplateGallery({
  blank,
  disabled,
  canDeleteTeam,
  onDeleteTeam,
  onPick,
}: {
  blank?: { label: string; sub: string };
  disabled?: boolean;
  canDeleteTeam?: (t: RoomTemplate) => boolean;
  onDeleteTeam?: (t: RoomTemplate) => Promise<boolean>;
  onPick: (pick: TemplatePick) => void;
}) {
  const [team, setTeam] = useState<RoomTemplate[] | null>(null);
  useEffect(() => {
    api.templates().then(setTeam, () => setTeam([]));
  }, []);
  const remove = async (t: RoomTemplate) => {
    if (onDeleteTeam && (await onDeleteTeam(t))) setTeam((list) => list && list.filter((x) => x.id !== t.id));
  };
  return (
    <>
      <div className="templates-grid">
        {blank && (
          <button type="button" className="template-card template-blank" disabled={disabled} onClick={() => onPick({ kind: "blank" })}>
            <span className="template-blank-pic" aria-hidden="true">
              <Icon name="plus" size="lg" />
            </span>
            <span className="template-card-text">
              <span className="template-card-name ellipsis">{blank.label}</span>
              <span className="template-card-sub ellipsis">{blank.sub}</span>
            </span>
          </button>
        )}
        {STARTER_TEMPLATES.map((t) => (
          <StarterCard key={t.id} t={t} disabled={disabled} onPick={(s) => onPick({ kind: "starter", id: s.id, name: s.name })} />
        ))}
      </div>
      <section className="templates-team" aria-labelledby="templates-team-title">
        <h3 id="templates-team-title" className="eyebrow">
          Your team's templates
        </h3>
        {!team && <div className="muted text-caption">Loading…</div>}
        {team?.length === 0 && <div className="muted text-caption">None yet. Right-click a room's name in a project and choose Save as Template to reuse its sketch and flowmaps.</div>}
        {!!team?.length && (
          <div className="templates-grid">
            {team.map((t) => (
              <div key={t.id} className="template-team-item">
                <button type="button" className="template-card template-team" title={t.description || t.name} disabled={disabled} onClick={() => onPick({ kind: "team", id: t.id, name: t.name })}>
                  <span className="template-blank-pic" aria-hidden="true">
                    <Icon name="template" size="lg" />
                  </span>
                  <span className="template-card-text">
                    <span className="template-card-name ellipsis">{t.name}</span>
                    <span className="template-card-sub ellipsis">{[plural(t.flowmaps.length, "flowmap"), t.createdByName && `by ${t.createdByName}`].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
                {onDeleteTeam && canDeleteTeam?.(t) && (
                  <button
                    type="button"
                    className="icon-btn small template-delete"
                    title="Delete template (rooms made from it keep everything)"
                    aria-label={`Delete template ${t.name}`}
                    onClick={() => void remove(t)}
                  >
                    <Icon name="trash" size="xs" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
