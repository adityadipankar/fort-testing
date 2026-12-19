import { builtInCatalog, embedProducts, productLookup, sampleDesign, surveyOnly } from "@signal/core";
import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { createOption, createProject, createRoom, setSurveyStatus, upsertProducts } from "./repo";
import { projects } from "./schema";

export const DEMO_PROJECT_ID = "prj_frankfurt_hq";

/** Load the built-in catalog (samples + generic devices and cables) and the demo project from the mockups. Safe to run twice. */
export async function seed(db: Db): Promise<void> {
  await upsertProducts(db, builtInCatalog());
  const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, DEMO_PROJECT_ID));
  if (!existing) await seedSampleProject(db, { teamId: null });
}

/**
 * Add the sample project ("Frankfurt HQ Refit") for a team, so a new team has
 * something to look at. With a `suffix`, every id gets it appended (ids are
 * global, so each team's copy needs its own). Returns the project id.
 */
export async function seedSampleProject(db: Db, opts: { teamId: string | null; suffix?: string; ownerId?: string }): Promise<string> {
  const idOf = (base: string) => (opts.suffix ? `${base}_${opts.suffix}` : base);
  const projectId = idOf(DEMO_PROJECT_ID);
  await createProject(db, {
    id: projectId,
    teamId: opts.teamId,
    ownerId: opts.ownerId ?? null,
    name: "Frankfurt HQ Refit",
    client: "Demo client",
    site: "North Building · Level 4",
    description: "Sample project from the design mockups.",
  });
  const roomsToCreate = [
    { id: "rm_cr402", name: "Conference Room 4.02", code: "CR-402",
      description: "Primary presentation and video-conferencing room. Dual displays, ceiling mic array, and a networked DSP core routed to the main rack." },
    { id: "rm_boardroom", name: "Boardroom - Level 3", code: "BR-301", description: "" },
    { id: "rm_training_a", name: "Training Room A", code: "TR-A", description: "" },
    { id: "rm_huddle_21", name: "Huddle Space 2.1", code: "HS-201", description: "" },
  ];
  for (const r of roomsToCreate) {
    const survey = r.id === "rm_cr402" ? surveyOnly(sampleDesign()) : undefined;
    await createRoom(db, { ...r, id: idOf(r.id), projectId, surveyedBy: "Site survey team", survey });
  }
  // Submitting freezes the sketch as v1; both flowmaps below are based on it.
  await setSurveyStatus(db, idOf("rm_cr402"), "submitted");

  // Option A is the fully mapped sample; Option B starts fresh from the survey.
  // The sample's products travel with it, like any design's (there is no catalog to look them up in).
  const mapped = embedProducts(sampleDesign(), productLookup(builtInCatalog()));
  await createOption(db, { id: idOf("opt_cr402_a"), roomId: idOf("rm_cr402"), name: "Option A · Standard", design: mapped });
  await createOption(db, { id: idOf("opt_cr402_b"), roomId: idOf("rm_cr402"), name: "Option B · Premium" });
  return projectId;
}
