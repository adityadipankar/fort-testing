import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { createProposal, listProposals } from "./proposals";
import type { Db } from "./client";
import { avatarVersion, openSession, setTeamLogo, signUp, teamsOf, type SignedIn } from "./accounts";
import { DEMO_LOGO_KEY } from "./demoLogo";
import { users } from "./schema";
import { DEMO_PROJECT_ID, seedSampleProject } from "./seed";
import { defaultProposalDoc } from "@signal/core";
import { getProjectTree } from "./repo";

/** The account preview builds sign visitors in as (see AppOptions.demoLogin in apps/api). */
export const DEMO_EMAIL = "demo@preview.rigg.design";
/** The demo account's copy of the sample project, and the proposal in it. */
export const DEMO_ACCOUNT_PROJECT_ID = `${DEMO_PROJECT_ID}_demo`;
export const DEMO_PROPOSAL_ID = "pr_demo";

/** The made-up AV company the demo account works for, as in our product pictures. */
export const DEMO_TEAM_NAME = "Northline AV";

/**
 * Sign in as the demo account, making it on first use: its own team with a
 * copy of the sample project and one proposal in it, onboarding done. The
 * password is random and never shown, so the account can only be reached
 * through the demo sign-in, which only preview builds turn on.
 */
export async function demoSignIn(db: Db, userAgent = ""): Promise<SignedIn> {
  const [existing] = await db.select().from(users).where(eq(users.email, DEMO_EMAIL));
  if (existing) {
    const teamId = (await teamsOf(db, existing.id))[0]?.id;
    if (teamId) {
      const user = { id: existing.id, email: existing.email, name: existing.name, emailVerified: !!existing.emailVerifiedAt, onboarded: true, toursSeen: existing.toursSeen, avatar: avatarVersion(existing.avatarKey), hasPassword: true };
      return openSession(db, { user, teamId, newTeam: false, linked: false, created: false }, userAgent);
    }
  }
  const s = await signUp(db, { email: DEMO_EMAIL, password: randomBytes(24).toString("base64url"), name: "Demo", teamName: DEMO_TEAM_NAME, userAgent });
  await setTeamLogo(db, s.teamId, DEMO_LOGO_KEY);
  await db.update(users).set({ onboardedAt: new Date() }).where(eq(users.id, s.user.id));
  const projectId = await seedSampleProject(db, { teamId: s.teamId, ownerId: s.user.id, suffix: "demo" });
  // ids are global: the suffix above makes the project DEMO_ACCOUNT_PROJECT_ID.
  if (!(await listProposals(db, projectId)).length) {
    const tree = await getProjectTree(db, projectId, () => undefined);
    let n = 0;
    const doc = defaultProposalDoc(
      {
        rooms: tree.rooms.map((r) => ({
          id: r.id,
          hasSketch: r.areaCount > 0 || r.objectCount > 0,
          flowmaps: r.options.map((o) => ({ id: o.id, approved: o.status === "approved", updatedAt: new Date(o.updatedAt).toISOString() })),
        })),
      },
      (p) => `${p}_demo${++n}`,
    );
    await createProposal(db, { id: DEMO_PROPOSAL_ID, projectId, name: "Proposal", doc, userId: s.user.id });
  }
  return { ...s, user: { ...s.user, onboarded: true } };
}
