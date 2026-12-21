import type { DocFontInfo } from "@signal/client";
import type { DocFont } from "@signal/report";
import { api } from "../api";

/** The team's document typeface as the report renderer takes it: inlined files as they are, the rest read from the team's font files. */
export function docFont(f: DocFontInfo | null | undefined): DocFont | null {
  if (!f) return null;
  return { family: f.family, faces: f.faces.map((x) => ({ url: x.url ?? api.fontFileUrl(x.id), weight: x.weight, style: x.style, format: x.format })) };
}
