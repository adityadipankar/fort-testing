import type { ReactNode } from "react";
import { Icon, type IconSize } from "./Icon";

/** The three kinds of file in a room. */
export type FileKind = "project" | "room" | "survey" | "flowmap" | "bom" | "proposal" | "drawings" | "invoice";

const KIND: Record<FileKind, { cls: string; icon: "folder" | "area" | "sketch" | "flow" | "bom" | "proposal" | "drawings" | "invoice"; label: string }> = {
  project: { cls: "kind-project", icon: "folder", label: "Project" },
  room: { cls: "kind-room", icon: "area", label: "Room" },
  survey: { cls: "kind-survey", icon: "sketch", label: "Sketch" },
  flowmap: { cls: "kind-flowmap", icon: "flow", label: "Flowmap" },
  bom: { cls: "kind-bom", icon: "bom", label: "Bill of materials" },
  proposal: { cls: "kind-proposal", icon: "proposal", label: "Proposal" },
  drawings: { cls: "kind-drawings", icon: "drawings", label: "Drawing package" },
  invoice: { cls: "kind-invoice", icon: "invoice", label: "Invoice" },
};

const ICON: Record<"xs" | "sm" | "lg", IconSize> = { xs: "2xs", sm: "sm", lg: "md" };

/** A file's type: its icon in a rounded square filled with the type's colour (amber project, violet survey, blue flowmap, green BOM). */
export function KindTile({ kind, size = "sm" }: { kind: FileKind; size?: "xs" | "sm" | "lg" }) {
  const k = KIND[kind];
  return (
    <span className={`tile ${k.cls} ${size === "sm" ? "" : size}`} title={k.label} aria-label={k.label} role="img">
      <Icon name={k.icon} size={ICON[size]} />
    </span>
  );
}

/**
 * The bottom of a project / survey / flowmap card: the type tile, the name, and
 * the project with a rounded "edited" time underneath.
 */
export function CardFoot({ kind, name, sub, children }: { kind: FileKind; name: ReactNode; sub: ReactNode; children?: ReactNode }) {
  return (
    <div className="card-foot">
      <KindTile kind={kind} size="lg" />
      <div className="card-foot-text">
        <div className="card-foot-name">
          <span className="ellipsis">{name}</span>
          {children}
        </div>
        <div className="card-foot-sub">{sub}</div>
      </div>
    </div>
  );
}
