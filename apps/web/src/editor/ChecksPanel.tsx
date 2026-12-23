import { useMemo, useState } from "react";
import { ISSUE_GROUPS, type Issue, type IssueSeverity, type RoomDesign } from "@signal/core";
import { Icon } from "../ui/Icon";

/** What the map shows for the checks: the worst severity per thing, flagged ports, and the issue in focus. */
export interface CanvasChecks {
  /** Worst severity per object, connection or rack id. */
  level: Map<string, IssueSeverity>;
  /** Flagged ports by "objectId/portId"; only while the Checks panel is open, so the map stays calm otherwise. */
  ports: Map<string, IssueSeverity> | null;
  /** Ids of the issue hovered or picked in the Checks panel: those light up, the rest of the map fades. */
  focus: Set<string> | null;
}

const worse = (a: IssueSeverity | undefined, b: IssueSeverity): IssueSeverity => (a === "error" || b === "error" ? "error" : "warning");

export function canvasChecks(issues: Issue[], panelOpen: boolean, focus: Issue | null): CanvasChecks {
  const level = new Map<string, IssueSeverity>();
  const ports = new Map<string, IssueSeverity>();
  for (const i of issues) {
    for (const id of i.refs) level.set(id, worse(level.get(id), i.severity));
    for (const k of i.ports ?? []) ports.set(k, worse(ports.get(k), i.severity));
  }
  // The devices at a flagged port stay lit too, so a mismatched cable shows both ends.
  const focusIds = focus ? new Set([...focus.refs, ...(focus.ports ?? []).map((k) => k.slice(0, k.indexOf("/")))]) : null;
  return { level, ports: panelOpen ? ports : null, focus: focusIds };
}

/** An issue's severity at the start of its row: a circle for an error, a triangle for a warning. */
export function SeverityIcon({ severity }: { severity: IssueSeverity }) {
  const error = severity === "error";
  return (
    <span className={`check-mark ${severity}`} role="img" aria-label={error ? "Error" : "Warning"}>
      <Icon name={error ? "error" : "alert"} weight="fill" />
    </span>
  );
}

/** A stable key for an issue, so the picked one survives edits that don't fix it. */
export const issueKey = (i: Issue) => `${i.code}|${i.refs.join(",")}|${(i.ports ?? []).join(",")}`;

type Filter = "all" | IssueSeverity;

/**
 * The Checks panel in the flowmap editor: every rule-based problem in the
 * design (wrong signal, a port used twice, nothing plugged in, no power, a
 * cable with no type…), grouped, with errors first. Hovering one lights it up
 * on the map; clicking selects it and brings it into view.
 */
export function ChecksPanel({
  issues,
  design,
  picked,
  onPick,
  onHover,
}: {
  issues: Issue[];
  design: RoomDesign;
  picked: string | null;
  onPick: (issue: Issue) => void;
  onHover: (issue: Issue | null) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  const shown = filter === "all" ? issues : issues.filter((i) => i.severity === filter);
  const groups = useMemo(
    () =>
      ISSUE_GROUPS.map((g) => ({
        ...g,
        items: shown.filter((i) => i.group === g.key).sort((a, b) => Number(a.severity === "warning") - Number(b.severity === "warning")),
      })).filter((g) => g.items.length > 0),
    [shown],
  );
  const empty = design.objects.length === 0;

  return (
    <aside className="panel checks-panel" aria-label="Checks">
      {issues.length === 0 ? (
        <div className="checks-clear">
          <span className="checks-clear-icon">
            <Icon name="check" size="md" weight="bold" />
          </span>
          <strong>{empty ? "Nothing to check yet" : "No problems found"}</strong>
          <span className="muted">
            {empty
              ? "Add objects and connect them; Rigg checks signals, ports, power and cables as you go."
              : "Signals match, every port has one cable, devices are powered and every cable has a type."}
          </span>
        </div>
      ) : (
        <>
          <div className="checks-filter seg" role="tablist" aria-label="Show">
            <button role="tab" aria-selected={filter === "all"} className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>
              All <span className="checks-count">{issues.length}</span>
            </button>
            <button role="tab" aria-selected={filter === "error"} className={filter === "error" ? "on" : ""} onClick={() => setFilter("error")} disabled={errors === 0}>
              Errors <span className="checks-count error">{errors}</span>
            </button>
            <button role="tab" aria-selected={filter === "warning"} className={filter === "warning" ? "on" : ""} onClick={() => setFilter("warning")} disabled={warnings === 0}>
              Warnings <span className="checks-count warning">{warnings}</span>
            </button>
          </div>
          <div className="checks-body" onMouseLeave={() => onHover(null)}>
            {groups.map((g) => (
              <section key={g.key} className="checks-group">
                <h3>
                  {g.label} <span className="muted w-regular">· {g.items.length}</span>
                </h3>
                <ul>
                  {g.items.map((i) => {
                    const k = issueKey(i);
                    return (
                      <li key={k}>
                        <button
                          type="button"
                          className={`check-item ${i.severity}${picked === k ? " on" : ""}`}
                          onMouseEnter={() => onHover(i)}
                          onFocus={() => onHover(i)}
                          onClick={() => onPick(i)}
                          title={i.refs.length ? "Show on the map" : undefined}
                        >
                          <SeverityIcon severity={i.severity} />
                          <span className="check-text">{i.message}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

/** The Checks button in the editor's top bar: a count badge in the worst severity. */
export function ChecksButton({ issues, open, onClick }: { issues: Issue[]; open: boolean; onClick: () => void }) {
  const errors = issues.filter((i) => i.severity === "error").length;
  const n = errors || issues.length;
  const tone = errors ? "error" : issues.length ? "warning" : "ok";
  const title = errors
    ? `${errors} error${errors === 1 ? "" : "s"} and ${issues.length - errors} warning${issues.length - errors === 1 ? "" : "s"} in this flowmap`
    : issues.length
      ? `${issues.length} warning${issues.length === 1 ? "" : "s"} in this flowmap`
      : "No problems found in this flowmap";
  return (
    <button type="button" className={`btn checks-btn${open ? " on" : ""}`} onClick={onClick} aria-pressed={open} title={title} data-key="checks">
      <Icon name={tone === "ok" ? "check" : "alert"} /> Checks
      {tone !== "ok" && <span className={`checks-count ${tone}`}>{n}</span>}
    </button>
  );
}
