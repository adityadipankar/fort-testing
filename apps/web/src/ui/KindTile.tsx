import { Icon, type IconSize } from "./Icon";

/** The three kinds of file in a room. */
export type FileKind = "survey" | "flowmap" | "bom";

const KIND: Record<FileKind, { cls: string; icon: "pencil" | "flow" | "bom"; label: string }> = {
  survey: { cls: "sketch", icon: "pencil", label: "Site survey" },
  flowmap: { cls: "flow", icon: "flow", label: "Flowmap" },
  bom: { cls: "billing", icon: "bom", label: "Bill of materials" },
};

const ICON: Record<"xs" | "sm" | "lg", IconSize> = { xs: "2xs", sm: "sm", lg: "md" };

/** A file's type: its icon in a rounded square filled with the type's colour (violet survey, blue flowmap, green BOM). */
export function KindTile({ kind, size = "sm" }: { kind: FileKind; size?: "xs" | "sm" | "lg" }) {
  const k = KIND[kind];
  return (
    <span className={`tile ${k.cls} ${size === "sm" ? "" : size}`} title={k.label} aria-label={k.label} role="img">
      <Icon name={k.icon} size={ICON[size]} />
    </span>
  );
}
