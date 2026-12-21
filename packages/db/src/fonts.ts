import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "./client";
import { teamFonts, users } from "./schema";

export type FontFormat = "woff2" | "woff" | "ttf" | "otf";
export type FontStyle = "normal" | "italic";

export interface TeamFont {
  id: string;
  family: string;
  weight: number;
  style: FontStyle;
  format: FontFormat;
  fileName: string;
  licenceNote: string;
  licenceConfirmedAt: Date;
  /** Who confirmed the licence (null once they leave and their account is deleted). */
  licenceConfirmedBy: { id: string; name: string; email: string } | null;
}

/** A team's uploaded fonts, by family then weight. */
export async function listFonts(db: Db, teamId: string): Promise<(TeamFont & { fileKey: string })[]> {
  const rows = await db
    .select({ f: teamFonts, u: { id: users.id, name: users.name, email: users.email } })
    .from(teamFonts)
    .leftJoin(users, eq(users.id, teamFonts.licenceConfirmedBy))
    .where(eq(teamFonts.teamId, teamId))
    .orderBy(asc(teamFonts.family), asc(teamFonts.weight), asc(teamFonts.style));
  return rows.map(({ f, u }) => ({
    id: f.id,
    family: f.family,
    weight: f.weight,
    style: f.style,
    format: f.format,
    fileName: f.fileName,
    fileKey: f.fileKey,
    licenceNote: f.licenceNote,
    licenceConfirmedAt: f.licenceConfirmedAt,
    licenceConfirmedBy: u?.id ? u : null,
  }));
}

export const newFontId = () => `fnt_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

export async function addFont(
  db: Db,
  teamId: string,
  userId: string,
  f: { id: string; family: string; weight: number; style: FontStyle; format: FontFormat; fileKey: string; fileName: string; licenceNote: string },
) {
  await db.insert(teamFonts).values({ ...f, teamId, licenceConfirmedBy: userId, licenceConfirmedAt: new Date() });
  return (await listFonts(db, teamId)).find((x) => x.id === f.id)!;
}

/** Removes a font; returns its file key (to delete from storage), or null when there was none. */
export async function removeFont(db: Db, teamId: string, fontId: string): Promise<string | null> {
  const [row] = await db.delete(teamFonts).where(and(eq(teamFonts.teamId, teamId), eq(teamFonts.id, fontId))).returning();
  return row?.fileKey ?? null;
}

/** One font's file key, when it belongs to the team. */
export async function fontFileKey(db: Db, teamId: string, fontId: string): Promise<string | null> {
  const [row] = await db.select({ key: teamFonts.fileKey }).from(teamFonts).where(and(eq(teamFonts.teamId, teamId), eq(teamFonts.id, fontId)));
  return row?.key ?? null;
}
