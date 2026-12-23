/**
 * Seat types: what someone in a team may do with each kind of file. A team
 * owner or admin gives each member a seat type (Design, Finance, Survey,
 * Viewer) or sets the rights one by one (Custom). Owners and admins can always
 * edit everything. A member's rights cap what project sharing gives them: they
 * get the lower of the two. People outside the team, invited to one project,
 * have only that project's role.
 */

export type FileKind = "sketch" | "flowmap" | "bom" | "proposal";
export type FileRight = "edit" | "view" | "none";
export type SeatRights = Record<FileKind, FileRight>;

export const FILE_KINDS: { kind: FileKind; label: string }[] = [
  { kind: "sketch", label: "Sketches and surveys" },
  { kind: "flowmap", label: "Flowmaps" },
  { kind: "bom", label: "BOMs" },
  { kind: "proposal", label: "Proposals" },
];
export const FILE_RIGHT_LABEL: Record<FileRight, string> = { edit: "Can edit", view: "Can view", none: "Hidden" };

export type SeatKind = "design" | "finance" | "survey" | "viewer" | "custom";
const all = (r: FileRight): SeatRights => ({ sketch: r, flowmap: r, bom: r, proposal: r });
export const SEAT_TYPES: { type: Exclude<SeatKind, "custom">; label: string; help: string; rights: SeatRights }[] = [
  { type: "design", label: "Design", help: "Edits sketches, flowmaps, BOMs and proposals", rights: all("edit") },
  { type: "finance", label: "Finance", help: "Edits BOMs and proposals; doesn't see sketches or flowmaps", rights: { sketch: "none", flowmap: "none", bom: "edit", proposal: "edit" } },
  { type: "survey", label: "Survey", help: "Edits sketches and surveys; views the rest", rights: { sketch: "edit", flowmap: "view", bom: "view", proposal: "view" } },
  { type: "viewer", label: "Viewer", help: "Opens everything and comments, changes nothing", rights: all("view") },
];
export const SEAT_TYPE_LABEL: Record<SeatKind, string> = { design: "Design", finance: "Finance", survey: "Survey", viewer: "Viewer", custom: "Custom" };

const RIGHTS: FileRight[] = ["edit", "view", "none"];
export function isSeatRights(v: unknown): v is SeatRights {
  return !!v && typeof v === "object" && FILE_KINDS.every((k) => RIGHTS.includes((v as Record<string, FileRight>)[k.kind] as FileRight));
}

/**
 * What a member may do with each kind of file. Owners and admins: everything.
 * Members without rights of their own follow their seat (editor = Design,
 * viewer = Viewer), as before seat types.
 */
export function rightsOf(role: "owner" | "admin" | "member", seat: "editor" | "viewer" | null | undefined, rights: SeatRights | null | undefined): SeatRights {
  if (role !== "member") return all("edit");
  if (isSeatRights(rights)) return rights;
  return all(seat === "viewer" ? "view" : "edit");
}

export function seatTypeOf(rights: SeatRights): SeatKind {
  return SEAT_TYPES.find((t) => FILE_KINDS.every((k) => t.rights[k.kind] === rights[k.kind]))?.type ?? "custom";
}

/**
 * Whether these rights take a paid editor seat: any right to edit does, so
 * only view-only seats are free (decided with Aditya, 2026-12-21).
 */
export function isPaidRights(rights: SeatRights): boolean {
  return FILE_KINDS.some((k) => rights[k.kind] === "edit");
}

/** Design and Viewer, the two seats every plan has. Finance, Survey and Custom need the "seatRights" feature. */
export function isPlainSeat(rights: SeatRights): boolean {
  const type = seatTypeOf(rights);
  return type === "design" || type === "viewer";
}

/** The lower of a project role and a seat right ("none" hides the file). */
export function capRight(role: "edit" | "view", right: FileRight): FileRight {
  return right === "none" ? "none" : role === "view" || right === "view" ? "view" : "edit";
}
