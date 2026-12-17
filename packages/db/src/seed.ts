import { SAMPLE_PRODUCTS, emptyDesign, sampleDesign } from "@signal/core";
import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { createOption, createProject, createRoom, upsertProducts } from "./repo";
import { projects } from "./schema";

export const DEMO_PROJECT_ID = "prj_frankfurt_hq";

/** Load the sample catalog and the demo project from the mockups. Safe to run twice. */
export async function seed(db: Db): Promise<void> {
  await upsertProducts(db, SAMPLE_PRODUCTS);
  const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, DEMO_PROJECT_ID));
  if (existing) return;

  await createProject(db, {
    id: DEMO_PROJECT_ID,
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
  for (const r of roomsToCreate) await createRoom(db, { ...r, projectId: DEMO_PROJECT_ID });

  await createOption(db, { id: "opt_cr402_a", roomId: "rm_cr402", name: "Option A · Standard", design: sampleDesign(), status: "mapping" });
  await createOption(db, { id: "opt_cr402_b", roomId: "rm_cr402", name: "Option B · Premium", design: emptyDesign() });
  await createOption(db, { id: "opt_boardroom_a", roomId: "rm_boardroom", name: "Option A", design: emptyDesign() });
  await createOption(db, { id: "opt_training_a", roomId: "rm_training_a", name: "Option A", design: emptyDesign() });
  await createOption(db, { id: "opt_huddle_a", roomId: "rm_huddle_21", name: "Option A", design: emptyDesign() });
}
