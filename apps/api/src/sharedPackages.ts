import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { PackageCommentInput, PackageCommentPatch, type PackageComment, type PackageContent, type PackageDoc } from "@signal/core";
import {
  addPackageComment,
  deletePackageComment,
  editPackageComment,
  endGuestSession,
  extendGuestSession,
  getDrawingPackage,
  getGuest,
  getProjectDeletedAt,
  getProjectRow,
  getSession,
  GUEST_INVITE_DAYS,
  GUEST_LINK_MINUTES,
  guestSignInEmail,
  isSharedWith,
  listPackageComments,
  listPackageShares,
  nameGuest,
  NotFoundError,
  notifyPackageComment,
  packageChanged,
  packagePeople,
  peopleForClients,
  peopleWithAccess,
  projectAccess,
  projectOfDrawingPackage,
  resolvePackageThread,
  sharePackage,
  signInGuestByCode,
  signInGuestByLink,
  startGuestSignIn,
  teamBrandOfProject,
  touchPackageShare,
  unsharePackage,
  usersByEmail,
  type CommentAuthor,
  type Db,
  type DrawingPackageRow,
  type GuestSignedIn,
  type NotificationRow,
  type ProjectAccess,
  type SessionInfo,
} from "@signal/db";
import { renderPackage } from "@signal/report";
import { linkEmail, type Mail } from "./mail";
import { reportError } from "./sentry";

/*
 * Drawing packages shared with clients (packages/db packageSharing.ts).
 *
 * Clients open /d/<package id>. They sign in with a link or a code sent to
 * the email the package is shared with, or with their Rigg account if they
 * have one. The guest cookie is read here and nowhere else: to the rest of the
 * API someone with only that cookie is signed out.
 */

export const GUEST_COOKIE = "rigg_guest";

type Limit = (key: string) => boolean;
interface Deps {
  db: Db;
  body: <T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, schema: T) => Promise<z.infer<T>>;
  limiter: (max: number, windowMs: number) => Limit;
  clientIp: (c: Context) => string;
  sessionToken: (c: Context) => string;
  appUrl: (c: Context) => string;
  canEmail: boolean;
  send: (mail: Mail) => Promise<void>;
  push: (rows: NotificationRow[]) => Promise<void>;
  contentOf: (projectId: string, doc: PackageDoc) => Promise<PackageContent>;
  planLinks: (doc: PackageDoc) => Promise<Record<string, string>>;
  readLogo: (key: string | null) => Promise<string | null>;
  audit: (user: SessionInfo["user"], projectId: string, action: "project.drawings_shared" | "project.drawings_unshared", details: Record<string, unknown>) => Promise<unknown>;
}
/** Someone who may see a shared package. The team is sent on to the package itself. */
type Visitor = { team: true } | (CommentAuthor & { team: false; email: string; guest: boolean });

const email = z.string().trim().toLowerCase().email().max(254);
const SLOW_DOWN = "Too many tries. Wait a few minutes, then try again.";
const HOUR = 60 * 60 * 1000;

export function sharedPackages({ db, body, limiter, clientIp, sessionToken, appUrl, canEmail, send, push, contentOf, planLinks, readLogo, audit }: Deps) {
  const allowLink = limiter(5, HOUR / 4);
  const allowLinksTo = limiter(8, HOUR);
  const allowSignIn = limiter(15, HOUR / 4);
  const allowSignInsTo = limiter(30, HOUR);
  const allowComment = limiter(60, HOUR / 6);
  const allowInvite = limiter(60, HOUR);
  const slow = (ok: boolean) => {
    if (!ok) throw new HTTPException(429, { message: SLOW_DOWN });
  };

  const pageOf = (c: Context, packageId: string) => `${appUrl(c)}/d/${encodeURIComponent(packageId)}`;
  const setGuestCookie = (c: Context, token: string, expires: Date) =>
    setCookie(c, GUEST_COOKIE, token, {
      httpOnly: true,
      sameSite: "Lax",
      secure: new URL(c.req.url).protocol === "https:" || c.req.header("x-forwarded-proto") === "https",
      path: "/",
      expires,
    });

  /** The email a client signs in from. Someone with a Rigg account logs in to it instead. */
  const sendSignIn = async (c: Context, p: { id: string; name: string; projectId: string }, to: string, invite?: { by: SessionInfo["user"]; message?: string }) => {
    const [account] = await usersByEmail(db, [to]);
    const [{ name: company }, project] = await Promise.all([teamBrandOfProject(db, p.projectId), getProjectRow(db, p.projectId)]);
    const start = account ? null : await startGuestSignIn(db, p.id, to, invite ? "invite" : "request");
    const by = invite && [invite.by.name || invite.by.email, company].filter(Boolean).join(" at ");
    const how = account ? "Log in with your Rigg account to see it." : "You don't need an account or a password.";
    await send(
      linkEmail({
        to,
        name: account?.name || undefined,
        subject: invite ? `${invite.by.name || invite.by.email} shared drawings for ${project.name}` : `Your link to the drawings for ${project.name}`,
        intro: invite
          ? `${by} shared "${p.name}" for ${project.name} with you. You can look through the drawings and comment on them.${invite.message ? `\n\n"${invite.message}"` : ""}\n\n${how}`
          : `Here is your link to "${p.name}" for ${project.name}${company ? ` from ${company}` : ""}. ${how}`,
        button: "Open the drawings",
        url: `${pageOf(c, p.id)}${start ? `?key=${encodeURIComponent(start.token)}` : "?login=1"}`,
        code: start?.code,
        outro: `${start ? `The link and the code work once, for ${invite ? `${GUEST_INVITE_DAYS} days` : `${GUEST_LINK_MINUTES} minutes`}. You can always ask for a new one on the page. ` : ""}They are only for you, so please don't forward this email. If you weren't expecting it, you can ignore it.`,
      }),
    );
  };

  /** Who is looking at this package, or null when they first have to sign in. */
  const visitorOf = async (c: Context, packageId: string): Promise<{ who: Visitor; projectId: string } | null> => {
    const projectId = await projectOfDrawingPackage(db, packageId);
    if (!projectId || (await getProjectDeletedAt(db, projectId))) return null;
    const token = sessionToken(c);
    const session = token ? await getSession(db, token) : null;
    if (session) {
      const { user } = session;
      const access = await projectAccess(db, user, projectId);
      if (access && access.rights?.flowmap !== "none") return { who: { team: true }, projectId };
      if (user.emailVerified !== false && (await isSharedWith(db, packageId, user.email))) return { who: { team: false, id: user.id, name: user.name || user.email.split("@")[0]!, email: user.email, guest: false }, projectId };
    }
    const guest = await getGuest(db, getCookie(c, GUEST_COOKIE) ?? "");
    if (guest && (await isSharedWith(db, packageId, guest.email))) return { who: { team: false, id: guest.id, name: guest.name, email: guest.email, guest: true }, projectId };
    return null;
  };
  /** A client who may read and write comments. */
  const client = async (c: Context) => {
    const packageId = c.req.param("id")!;
    const v = await visitorOf(c, packageId);
    if (!v || v.who.team) throw new HTTPException(403, { message: "This drawing package isn't shared with you any more." });
    return { packageId, projectId: v.projectId, who: v.who };
  };

  const state = async (packageId: string) => {
    const [comments, changed] = await Promise.all([listPackageComments(db, packageId), packageChanged(db, packageId)]);
    return { comments, ...changed };
  };

  /** Tell the people a comment concerns. It is saved whether or not anyone could be told. */
  const tell = async (c: Context, packageId: string, projectId: string, comment: PackageComment, all: PackageComment[], actor: CommentAuthor) => {
    try {
      const { name } = await getDrawingPackage(db, packageId);
      const { emails, added } = await notifyPackageComment(db, { packageId, projectId, packageName: name, comment, all, actor });
      await push(added);
      const drawings = `the drawings for ${(await getProjectRow(db, projectId)).name}`;
      const why: Record<string, string> = { mention: "mentioned you in", reply: "replied in", comment: "commented on" };
      const at = `?comment=${encodeURIComponent(comment.parentId ?? comment.id)}`;
      for (const e of emails)
        await send(
          linkEmail({
            to: e.to.email,
            name: e.to.name,
            subject: `${actor.name} ${why[e.reason]} ${drawings}`,
            intro: `${actor.name} ${why[e.reason]} ${drawings}: "${comment.text.slice(0, 400)}"`,
            button: "Open the comment",
            url: e.client ? `${pageOf(c, packageId)}${at}` : `${appUrl(c)}/drawings/${encodeURIComponent(packageId)}${at}`,
            outro: e.client ? "You get this email because this drawing package is shared with you." : "Change which emails you get in Settings > Notifications.",
          }),
        );
    } catch (e) {
      console.error("notifications", e);
      reportError(e, { job: "notifications" });
    }
  };

  type Place = { packageId: string; projectId: string; who: CommentAuthor };
  /** Only people who can be mentioned here are. */
  const allowed = async (at: Place, mentions: string[], team: boolean) => {
    if (!mentions.length) return [];
    const people = new Set((team ? await packagePeople(db, at.packageId, at.projectId) : await peopleForClients(db, at.packageId, at.projectId)).map((p) => p.id));
    return mentions.filter((m) => people.has(m));
  };
  const post = async (c: Context, at: Place, team: boolean) => {
    const input = await body(c, PackageCommentInput);
    if (!at.who.name) throw new HTTPException(422, { message: "Enter your name before you comment." });
    slow(allowComment(at.who.id));
    await addPackageComment(db, at.packageId, at.who, { ...input, mentions: await allowed(at, input.mentions, team) });
    const out = await state(at.packageId);
    await tell(c, at.packageId, at.projectId, out.comments.find((x) => x.id === input.id)!, out.comments, at.who);
    return c.json(out, 201);
  };
  const change = async (c: Context, at: Place, team: boolean) => {
    const input = await body(c, PackageCommentPatch);
    const comment = c.req.param("comment")!;
    if (!at.who.name) throw new HTTPException(422, { message: "Enter your name first." });
    if ("resolved" in input) await resolvePackageThread(db, at.packageId, comment, at.who, input.resolved);
    else await editPackageComment(db, at.packageId, comment, at.who, input.text, await allowed(at, input.mentions, team));
    return c.json(await state(at.packageId));
  };
  const remove = async (c: Context, at: Place) => {
    await deletePackageComment(db, at.packageId, c.req.param("comment")!, at.who);
    return c.json(await state(at.packageId));
  };

  /** What a client sees: the sheets as they are now, already drawn. Nothing else about the project goes along. */
  const sheets = async (c: Context, p: DrawingPackageRow) => {
    const [content, plans, brand, changed] = await Promise.all([contentOf(p.projectId, p.doc), planLinks(p.doc), teamBrandOfProject(db, p.projectId), packageChanged(db, p.id)]);
    const last = p.versions[p.versions.length - 1];
    const r = renderPackage({
      content,
      name: p.name,
      issues: p.versions,
      draft: !last || changed.changedAt > last.createdAt,
      logoUrl: await readLogo(brand.logoKey),
      locale: localeOf(c.req.query("locale")),
      date: changed.changedAt.toISOString(),
      plans,
    });
    return {
      name: p.name,
      project: content.project.name,
      company: brand.name,
      head: r.head,
      pages: r.pages.map(({ drawing: _, ...page }) => page),
      widthMm: r.widthMm,
      heightMm: r.heightMm,
      ...changed,
    };
  };

  return {
    publicRoutes(app: Hono<any>) {
      app.get("/d/:id", async (c) => {
        const packageId = c.req.param("id");
        const v = await visitorOf(c, packageId);
        if (!v) return c.json({ access: "none" });
        if (v.who.team) return c.json({ access: "team" });
        const { who, projectId } = v;
        const [out, comments, people] = await Promise.all([getDrawingPackage(db, packageId).then((p) => sheets(c, p)), listPackageComments(db, packageId), peopleForClients(db, packageId, projectId)]);
        await touchPackageShare(db, packageId, who.email);
        const token = getCookie(c, GUEST_COOKIE);
        const until = who.guest && token ? await extendGuestSession(db, token) : null;
        if (until) setGuestCookie(c, token!, until);
        return c.json({ access: "client", me: { id: who.id, name: who.name, email: who.email, guest: who.guest }, comments, people, ...out });
      });
      // The same answer whether or not the package is shared with them, and no wait that tells them apart.
      app.post("/d/:id/link", async (c) => {
        const input = await body(c, z.object({ email }));
        if (!canEmail) throw new HTTPException(503, { message: "Email isn't set up on this server yet." });
        slow(allowLink(clientIp(c) || "local") && allowLinksTo(input.email));
        const packageId = c.req.param("id");
        void (async () => {
          if (await isSharedWith(db, packageId, input.email)) await sendSignIn(c, await getDrawingPackage(db, packageId), input.email);
        })().catch((e) => (console.error("guest link", e), reportError(e, { job: "guest link" })));
        return c.json({ ok: true });
      });
      // Who a link is for, asked before Continue. It isn't used up by looking.
      app.post("/d/:id/sign-in/check", async (c) => {
        const { key } = await body(c, z.object({ key: z.string().min(1).max(200) }));
        slow(allowSignIn(`check|${clientIp(c)}`));
        const to = await guestSignInEmail(db, c.req.param("id"), key);
        if (!to) throw new HTTPException(410, { message: "This link has been used or has expired. Ask for a new one." });
        return c.json({ email: to });
      });
      app.post("/d/:id/sign-in", async (c) => {
        const input = await body(c, z.union([z.object({ key: z.string().min(1).max(200) }), z.object({ email, code: z.string().trim().regex(/^\d{6}$/, "The code has six digits.") })]));
        const packageId = c.req.param("id");
        slow(allowSignIn(clientIp(c) || "local"));
        let s: GuestSignedIn;
        if ("key" in input) s = await signInGuestByLink(db, packageId, input.key);
        else {
          slow(allowSignInsTo(input.email));
          s = await signInGuestByCode(db, packageId, input.email, input.code);
        }
        setGuestCookie(c, s.token, s.expiresAt);
        return c.json({ name: s.guest.name });
      });
      app.post("/d/:id/name", async (c) => {
        const { name } = await body(c, z.object({ name: z.string().trim().min(1).max(100) }));
        const { who } = await client(c);
        if (!who.guest) throw new HTTPException(409, { message: "Change your name in your Rigg settings." });
        await nameGuest(db, who.id, name);
        return c.json({ ok: true });
      });
      app.post("/d/sign-out", async (c) => {
        await endGuestSession(db, getCookie(c, GUEST_COOKIE) ?? "");
        deleteCookie(c, GUEST_COOKIE, { path: "/" });
        return c.json({ ok: true });
      });
      app.get("/d/:id/comments", async (c) => c.json(await state((await client(c)).packageId)));
      app.post("/d/:id/comments", async (c) => post(c, await client(c), false));
      app.patch("/d/:id/comments/:comment", async (c) => change(c, await client(c), false));
      app.delete("/d/:id/comments/:comment", async (c) => remove(c, await client(c)));
    },

    /** The team's side, behind the project's own access rules. */
    routes(app: Hono<any>) {
      type Team = { session: SessionInfo; access: ProjectAccess };
      const at = (c: Context): Place => {
        const { session, access } = c.var as Team;
        return { packageId: c.req.param("id")!, projectId: access.projectId, who: { id: session.user.id, name: session.user.name || session.user.email } };
      };
      app.get("/drawing-packages/:id/comments", async (c) => c.json(await state(c.req.param("id"))));
      app.post("/drawing-packages/:id/comments", async (c) => post(c, at(c), true));
      app.patch("/drawing-packages/:id/comments/:comment", async (c) => change(c, at(c), true));
      app.delete("/drawing-packages/:id/comments/:comment", async (c) => remove(c, at(c)));
      app.get("/drawing-packages/:id/people", async (c) => c.json(await packagePeople(db, c.req.param("id"), at(c).projectId)));

      // Who it is shared with is for the people who can change that.
      const sharer = (c: Context) => {
        const { access } = c.var as Team;
        if (access.role !== "edit" || !access.canShare) throw new HTTPException(403, { message: "Ask someone who can edit this project to share it." });
      };
      const shares = async (packageId: string) => ({ shares: await listPackageShares(db, packageId), canEmail });
      app.get("/drawing-packages/:id/shares", async (c) => (sharer(c), c.json(await shares(c.req.param("id")))));
      app.post("/drawing-packages/:id/shares", async (c) => {
        sharer(c);
        const input = await body(c, z.object({ email, message: z.string().trim().max(1000).optional() }));
        const { session } = c.var as Team;
        const { projectId } = at(c);
        slow(allowInvite(session.user.id));
        const p = await getDrawingPackage(db, c.req.param("id"));
        const inside = (await peopleWithAccess(db, projectId)).find((x) => x.email === input.email);
        if (inside) throw new HTTPException(409, { message: `${inside.name || inside.email} can already open this project, with all its drawings.` });
        const { added } = await sharePackage(db, p.id, input.email, session.user.id);
        await sendSignIn(c, p, input.email, { by: session.user, message: input.message });
        if (added) await audit(session.user, projectId, "project.drawings_shared", { packageId: p.id, package: p.name, email: input.email });
        return c.json(await shares(p.id), 201);
      });
      app.delete("/drawing-packages/:id/shares/:share", async (c) => {
        sharer(c);
        const p = await getDrawingPackage(db, c.req.param("id"));
        const gone = await unsharePackage(db, p.id, c.req.param("share"));
        if (!gone) throw new NotFoundError("They no longer have access.");
        await audit((c.var as Team).session.user, p.projectId, "project.drawings_unshared", { packageId: p.id, package: p.name, email: gone.email });
        return c.json(await shares(p.id));
      });
    },
  };
}

/** Dates on the sheets are written the way the reader writes them. */
function localeOf(wanted: string | undefined): string | undefined {
  try {
    return wanted ? Intl.getCanonicalLocales(wanted)[0] : undefined;
  } catch {
    return undefined;
  }
}
