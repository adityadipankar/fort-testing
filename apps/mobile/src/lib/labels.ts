/** How a sketch or flowmap status reads in lists (the project screen and Recent). */
export const STATUS_LABEL: Record<string, string> = {
  surveying: "In progress",
  submitted: "In review",
  mapping: "Mapping",
  bom_review: "BOM review",
  approved: "Approved",
};

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date (as the web's ago()). */
export function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
