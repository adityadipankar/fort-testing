import type { TeamFont } from "@signal/client";
import { api } from "../api";
import { onAccountChange } from "../session";

/**
 * The team's uploaded fonts, loaded into the page (FontFace API) so their
 * family names work in any font-family, e.g. proposal text. Files come from
 * the API on this origin, so no storage CORS is needed.
 */
const added = new Map<string, FontFace>();

export function registerTeamFonts(fonts: TeamFont[]) {
  if (typeof FontFace === "undefined") return;
  const keep = new Set(fonts.map((f) => f.id));
  for (const [id, face] of added) if (!keep.has(id)) (document.fonts.delete(face), added.delete(id));
  for (const f of fonts) {
    if (added.has(f.id)) continue;
    const face = new FontFace(f.family, `url(${api.fontFileUrl(f.id)})`, { weight: String(f.weight), style: f.style });
    added.set(f.id, face);
    document.fonts.add(face);
    face.load().then(
      () => document.querySelectorAll<HTMLElement>(`[data-font="${f.id}"]`).forEach((el) => (el.style.fontFamily = `"${f.family}"`)),
      () => {},
    );
  }
  // Previews in Settings show each font in itself.
  for (const f of fonts) document.querySelectorAll<HTMLElement>(`[data-font="${f.id}"]`).forEach((el) => (el.style.fontFamily = `"${f.family}"`));
}

/** Load the signed-in team's fonts (again after switching teams). */
export function loadTeamFonts() {
  api.fonts().then(registerTeamFonts, () => {});
}
onAccountChange(() => registerTeamFonts([]));
