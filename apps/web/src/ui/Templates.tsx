import { useEffect, useRef, useState } from "react";
import { coverPicture, STARTER_GROUPS, STARTER_TEMPLATES, type StarterGroup, type StarterTemplate } from "@signal/core";
import type { RoomTemplate } from "@signal/client";
import { api } from "../api";
import { Icon } from "./Icon";
import { TemplatePicture } from "./TemplatePicture";
import { useExitAnimation } from "./useExitAnimation";

/**
 * Starter templates: the built-in flowmaps, by the kind of room or system
 * they are for, and the team's own saved rooms, shown as picture cards to
 * start a project, a room or a flowmap from.
 */

/** Templates with a cover picture (apps/web/public/proposal-covers), which the strip shows. */
const PICTURED = STARTER_TEMPLATES.filter((t) => t.cover);

/** A built-in template's cover picture, or a small drawing of its flowmap until it has one. */
function StarterPicture({ t }: { t: StarterTemplate }) {
  return t.cover ? <img src={`/proposal-covers/${coverPicture(t.cover)}.webp`} alt="" loading="lazy" draggable={false} /> : <TemplatePicture outline={t.outline} />;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const starterSub = (t: StarterTemplate) => `${plural(t.deviceCount, "device")} · ${plural(t.cableCount, "cable")}${t.rackU ? ` · ${t.rackU}U rack` : ""}`;

/** One built-in template: its picture, name and what it holds (like Figma's community cards). */
export function StarterCard({ t, onPick, disabled }: { t: StarterTemplate; onPick: (t: StarterTemplate) => void; disabled?: boolean }) {
  return (
    <button type="button" className="template-card" title={t.description} disabled={disabled} onClick={() => onPick(t)}>
      <StarterPicture t={t} />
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
          {PICTURED.map((t) => (
            <StarterCard key={t.id} t={t} onPick={onPick} disabled={busy} />
          ))}
        </div>
        <button type="button" className="template-more" onClick={onSeeAll}>
          <span className="template-more-pics" aria-hidden="true">
            {PICTURED.slice(-4).map((t) => (
              <StarterPicture key={t.id} t={t} />
            ))}
          </span>
          <span className="template-more-label">See all {STARTER_TEMPLATES.length} templates</span>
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
 * The templates themselves: a search field and a filter by kind of room, an
 * optional Blank start, the built-in templates group by group, then the
 * team's own (deletable by whoever may). Shared by the dialogs and the
 * dashboard's Templates page.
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
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<StarterGroup | "all" | "team">("all");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...text: string[]) => words.every((w) => text.join(" ").toLowerCase().includes(w));
  const groups = STARTER_GROUPS.filter((g) => group === "all" || group === g.id)
    .map((g) => ({ ...g, templates: STARTER_TEMPLATES.filter((t) => t.group === g.id && matches(t.name, t.description, g.label)) }))
    .filter((g) => g.templates.length > 0);
  const teamShown = group === "all" || group === "team" ? team?.filter((t) => matches(t.name, t.description)) : [];
  // The team's section explains itself while empty, but stays out of a search or filter it has nothing for.
  const showTeam = group === "team" || !!teamShown?.length || (group === "all" && !words.length);
  useEffect(() => {
    api.templates().then(setTeam, () => setTeam([]));
  }, []);
  const remove = async (t: RoomTemplate) => {
    if (onDeleteTeam && (await onDeleteTeam(t))) setTeam((list) => list && list.filter((x) => x.id !== t.id));
  };
  return (
    <>
      <div className="templates-tools">
        <div className="search templates-search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input className="input" type="search" placeholder="Search templates…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search templates" />
        </div>
        <div className="templates-filters" role="group" aria-label="Show">
          {[{ id: "all" as const, label: "All" }, ...STARTER_GROUPS, { id: "team" as const, label: "Your team's" }].map((g) => (
            <button key={g.id} type="button" className={`filter-chip ${group === g.id ? "on" : ""}`} aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
              {g.label}
            </button>
          ))}
        </div>
      </div>
        {blank && group === "all" && !words.length && (
        <div className="templates-grid">
          <button type="button" className="template-card template-blank" disabled={disabled} onClick={() => onPick({ kind: "blank" })}>
            <span className="template-blank-pic" aria-hidden="true">
              <Icon name="plus" size="lg" />
            </span>
            <span className="template-card-text">
              <span className="template-card-name ellipsis">{blank.label}</span>
              <span className="template-card-sub ellipsis">{blank.sub}</span>
            </span>
          </button>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.id} className="templates-group" aria-labelledby={`templates-${g.id}`}>
          <h3 id={`templates-${g.id}`} className="eyebrow">
            {g.label}
          </h3>
          <div className="templates-grid">
            {g.templates.map((t) => (
              <StarterCard key={t.id} t={t} disabled={disabled} onPick={(s) => onPick({ kind: "starter", id: s.id, name: s.name })} />
            ))}
          </div>
        </section>
      ))}
      {!groups.length && !showTeam && <div className="muted text-caption">No templates match your search.</div>}
      {showTeam && (
        <section className="templates-group" aria-labelledby="templates-team-title">
          <h3 id="templates-team-title" className="eyebrow">
            Your team's templates
          </h3>
          {!team && <div className="muted text-caption">Loading…</div>}
          {!!team?.length && !teamShown?.length && <div className="muted text-caption">None match your search.</div>}
          {team?.length === 0 && <div className="muted text-caption">None yet. Right-click a room's name in a project and choose Save as Template to reuse its sketch and flowmaps.</div>}
          {!!teamShown?.length && (
            <div className="templates-grid">
              {teamShown.map((t) => (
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
      )}
    </>
  );
}
