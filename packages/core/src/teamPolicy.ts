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
export type ProjectStage = "survey" | "design" | "bom_review" | "with_client" | "approved";
export const PROJECT_STAGES: { stage: ProjectStage; label: string; help: string }[] = [
  { stage: "survey", label: "Surveying", help: "No flowmap yet" },
  { stage: "design", label: "Designing", help: "Flowmaps being drawn" },
  { stage: "bom_review", label: "BOM review", help: "A flowmap's BOM is in review" },
  { stage: "with_client", label: "With client", help: "An approval link is waiting on the client" },
  { stage: "approved", label: "Approved", help: "A flowmap is approved" },
];
export const stageRank = (s: ProjectStage) => PROJECT_STAGES.findIndex((x) => x.stage === s);
