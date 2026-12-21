/**
 * Team security rules that the API enforces and the web app explains: which
 * email domains may join a team, and the stages a project passes through on a
 * team admin's Overview.
 */

/** "Ana@Acme.COM" -> "acme.com"; "" when there's no @. */
export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : email.slice(at + 1).trim().toLowerCase();
}

/** A bare domain like "acme.com" or "av.acme.co.uk" (no @, no scheme, no path). */
export function isDomain(s: string): boolean {
  return s.length <= 253 && /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/.test(s);
}

/** Tidy what an admin typed: "@Acme.com", "https://acme.com/" -> "acme.com". */
export function cleanDomain(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");
}

/** May someone with this email join? No domains listed = anyone with an invite. */
export function domainAllowed(domains: readonly string[] | undefined, email: string): boolean {
  if (!domains?.length) return true;
  return domains.includes(emailDomain(email));
}

/** Most allowed domains a team can list. */
export const MAX_ALLOWED_DOMAINS = 20;

/**
 * Where a project is, by its furthest-along flowmap: still being surveyed, being
 * designed, its BOM under review, waiting on the client, or approved.
 */
/**
 * Where a project has got to, step by step from first survey to invoice
 * (Aditya 2026-12-21: the admin's tracker). A project is at the furthest step
 * it has reached; "new" has nothing yet.
 */
export type ProjectStage = "new" | "survey" | "flowmap" | "bom" | "proposal" | "sent" | "accepted" | "invoiced";
/** The steps a project goes through, in order ("new" is before the first). */
export type TrackStep = Exclude<ProjectStage, "new">;
export const PROJECT_STAGES: { stage: ProjectStage; label: string; help: string }[] = [
  { stage: "new", label: "Not started", help: "No survey drawn yet" },
  { stage: "survey", label: "Survey", help: "A room's site survey has been drawn" },
  { stage: "flowmap", label: "Flowmap", help: "A flowmap has been started" },
  { stage: "bom", label: "BOM", help: "A bill of materials has been made" },
  { stage: "proposal", label: "Proposal", help: "A proposal has been written" },
  { stage: "sent", label: "Sent", help: "A proposal has been sent to the client" },
  { stage: "accepted", label: "Accepted", help: "The client accepted a proposal" },
  { stage: "invoiced", label: "Invoiced", help: "An invoice has been sent" },
];
export const TRACK_STEPS = PROJECT_STAGES.filter((s) => s.stage !== "new") as { stage: TrackStep; label: string; help: string }[];
export const stageRank = (s: ProjectStage) => PROJECT_STAGES.findIndex((x) => x.stage === s);
/** The furthest step reached, from when each step was first reached (ISO dates). */
export function stageOf(track: Partial<Record<TrackStep, string>>): ProjectStage {
  let stage: ProjectStage = "new";
  for (const s of TRACK_STEPS) if (track[s.stage]) stage = s.stage;
  return stage;
}
