import { randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  OptionStatus,
  SurveyStatus,
  OBJECT_TYPES,
  Product,
  ProductCategory,
  RoomDesign,
  ITEM_TYPES,
  CABLE_TYPES,
  keepProducts,
  bomToCsv,
  generateBom,
  productLookup,
  validateDesign,
  checkPassword,
  PASSWORD_MAX,
  OnboardingAnswers,
} from "@signal/core";
import { hibpBreached, type BreachCheck } from "./breach";
import { linkEmail, mailerFromEnv, type Mail, type Mailer } from "./mail";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, mediaFromEnv, type ImageType, type MediaStore } from "./media";
import type { LiveHub } from "./live";
import { billingRoutes, type BillingHooks } from "./billing";
import { paddleFromEnv, type PaddleConfig } from "./paddle";
import { authorizeUrl, finishSignIn, googleFromEnv, randomToken, type GoogleConfig } from "./google";
import {
  AuthError,
  ForbiddenError,
  acceptInvite,
  createInvite,
  createLoginCode,
  googleAccount,
  openSession,
  redeemLoginCode,
  peekPasswordReset,
  requestEmailVerification,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
  RESET_MINUTES,
  VERIFY_DAYS,
  type PublicUser,
  describeInvite,
  getSession,
  listInvites,
  listMembers,
  logIn,
  logOut,
  removeMember,
  renameTeam,
  revokeInvite,
  seedSampleProject,
  saveOnboarding,
  createFirstDesign,
  firstDesignPath,
  setMemberRole,
  signUp,
  switchTeam,
  projectAccess,
  sameJson,
  accessibleProjects,
  sharedWithMe,
  projectOfRoom,
  projectOfOption,
  getSharing,
  setGeneralAccess,
  inviteToProject,
  setProjectMemberRole,
  removeProjectMember,
  type ProjectAccess,
  type Viewer,
  getSketchRevision,
  markOptionReviewed,
  type SessionInfo,
  type SignedIn,
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
  createOption,
  createProject,
  createRoom,
  getOption,
  getProjectTree,
  getRoom,
  renameRoom,
  saveSurvey,
  setOptionStatus,
  setSurveyStatus,
  listProducts,
  listLibrary,
  saveLibraryItem,
  deleteLibraryItem,
  listProjects,
  setProjectCover,
  saveDesign,
  listMyFiles,
  searchTeam,
  markOpened,
  clearOpened,
  moveToTrash,
  restoreFromTrash,
  listTrash,
  purgeTrash,
  renameProject,
  renameOption,
  duplicateProject,
  duplicateRoom,
  duplicateOption,
  setStarred,
  PlanLimitError,
  assertCanAdd,
  inviteTeamId,
  teamOfProject,
  type Db,
} from "@signal/db";

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

/** Clients may supply their own ids (the mobile app creates records offline). */
const ClientId = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/).optional();

const ProjectInput = z.object({
  id: ClientId,
  name: z.string().min(1),
  client: z.string().optional(),
  site: z.string().optional(),
  description: z.string().optional(),
});
const RoomInput = z.object({
  id: ClientId,
  name: z.string().min(1),
  code: z.string().optional(),
  description: z.string().optional(),
  surveyedBy: z.string().optional(),
  assignedTo: z.string().optional(),
});
const NameInput = z.object({ name: z.string().trim().min(1).max(200) });
const RenameRoomInput = z
  .object({ name: z.string().trim().min(1).max(200).optional(), sketchName: z.string().trim().min(1).max(200).optional() })
  .refine((v) => v.name !== undefined || v.sketchName !== undefined, { message: "Give a name or a sketchName." });
const SaveSurveyInput = z.object({ baseVersion: z.number().int().positive(), survey: RoomDesign });
const SurveyStatusInput = z.object({ status: SurveyStatus });
const OptionInput = z.object({ id: ClientId, name: z.string().min(1) });
/** liveId: the saver's live connection, so its own save isn't echoed back to it. */
const SaveDesignInput = z.object({ baseVersion: z.number().int().positive(), design: RoomDesign, liveId: z.string().max(40).optional() });
const OptionStatusInput = z.object({ status: OptionStatus });
const ReviewedInput = z.object({ rev: z.number().int().positive() });
const ProjectRoleInput = z.enum(["view", "edit"]);
const GeneralAccessInput = z.object({ generalAccess: z.enum(["invited", "team", "link"]), generalRole: ProjectRoleInput });
const ShareInviteInput = z.object({ emails: z.array(z.string().trim().toLowerCase().email().max(254)).min(1).max(50), role: ProjectRoleInput });

const Email = z.string().trim().email().max(254);
const Password = z.string().min(1, "Enter a password").max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);
const Role = z.enum(["owner", "admin", "member"]);
/** `client: "app"` asks for the session token in the body (mobile); browsers get an httpOnly cookie instead. */
const SignUpInput = z.object({
  email: Email,
  password: Password,
  name: z.string().trim().min(1).max(100),
  teamName: z.string().trim().max(100).optional(),
  inviteCode: z.string().max(200).optional(),
  client: z.literal("app").optional(),
});
const LogInInput = z.object({ email: Email, password: z.string().min(1).max(200), client: z.literal("app").optional() });
const ForgotInput = z.object({ email: Email });
const ResetInput = z.object({ token: z.string().min(1).max(200), password: Password, client: z.literal("app").optional() });
const VerifyInput = z.object({ token: z.string().min(1).max(200) });
const SwitchTeamInput = z.object({ teamId: z.string().min(1) });
const OnboardingInput = OnboardingAnswers.extend({ skipped: z.boolean().optional() });
const InviteInput = z.object({ role: Role.default("member"), email: z.union([Email, z.literal("")]).optional() });
const RoleInput = z.object({ role: Role });
const TeamInput = z.object({ name: z.string().trim().min(1).max(100) });

export const SESSION_COOKIE = "signal_session";

type Env = { Variables: { session: SessionInfo; token: string; access: ProjectAccess } };

/** A small fixed-window limiter for sign-in attempts (per instance; good enough to slow guessing). */
function limiter(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; until: number }>();
  return (key: string) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.until < now) {
      hits.set(key, { n: 1, until: now + windowMs });
      return true;
    }
    h.n++;
    return h.n <= max;
  };
}

async function body<T extends z.ZodType>(c: { req: { json: () => Promise<unknown> } }, schema: T): Promise<z.infer<T>> {
  const raw = await c.req.json().catch(() => {
    throw new HTTPException(400, { message: "Body must be JSON" });
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HTTPException(400, { message: z.prettifyError(parsed.error) });
  return parsed.data;
}

export interface AppOptions {
  /**
   * Give each new team a copy of the sample project at sign-up (default false:
   * new teams start empty and can add the sample from the projects page).
   */
  sampleProject?: boolean;
  /**
   * Reject sign-up passwords found in known breaches. Defaults to the Have I
   * Been Pwned range API; off under tests or with PASSWORD_BREACH_CHECK=off.
   */
  breachCheck?: BreachCheck | false;
  /** Sign in with Google. Defaults to GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET; off when unset. */
  google?: GoogleConfig | false;
  /**
   * Sends password reset and verification emails. Defaults to Postmark when
   * POSTMARK_SERVER_TOKEN is set (console output in development); false turns email off.
   */
  mailer?: Mailer | false;
  /** The web app's address for links in emails. Defaults to APP_URL, else the request's own origin. */
  appUrl?: string;
  /** File storage for uploads (project covers). Defaults to S3 when MEDIA_BUCKET is set; false turns uploads off. */
  media?: MediaStore | false;
  /**
   * Live editing rooms (see live.ts). Only a long-running server has one; the
   * serverless function leaves it out and the editor falls back to plain saves.
   */
  live?: LiveHub;
  /** Public WebSocket address of the live rooms (LIVE_URL, e.g. wss://api.rigg.design/live). */
  liveUrl?: string;
  /**
   * Paid plans through Paddle (see paddle.ts). Defaults to the PADDLE_* env;
   * false or unset leaves billing off, and then no plan limits apply.
   */
  paddle?: PaddleConfig | false;
}

const GOOGLE_COOKIE = "signal_google";
/** Where a Google sign-in for the mobile app may hand its code back to. */
const APP_SCHEMES = ["sitesurvey:", "riggsurvey:", "exp:", "exps:"];
const GoogleExchangeInput = z.object({ code: z.string().min(1).max(200), verifier: z.string().min(43).max(128) });

/**
 * HTTP API for the survey app and the signal mapping web app. Everything
 * except /health and /auth/* needs a signed-in session, and data is scoped
 * to the session's team.
 */
export function createApp(db: Db, opts: AppOptions = {}) {
  const app = new Hono<Env>();
  // Browser clients. Cookies are SameSite=Lax and CORS sends no credentials, so
  // other sites can't use a browser's session; the mobile app sends a Bearer token.
  app.use("*", cors());
  // Every answer depends on who is signed in: never let a browser or CDN keep a copy.
  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "private, no-store");
  });
  const allowAttempt = limiter(10, 15 * 60 * 1000);
  const allowEmail = limiter(3, 15 * 60 * 1000);
  const mailer = opts.mailer ?? mailerFromEnv();
  const media = opts.media === false ? null : (opts.media ?? (process.env.VITEST ? null : mediaFromEnv()));
  /** Projects as listed, with a short-lived link to any uploaded cover image. */
  /** Project cards for one team (or, with no team, any), each with this person's access; only those they can open. */
  const projectList = async (teamId: string | undefined, access: Map<string, ProjectAccess>) =>
    Promise.all(
      (await listProjects(db, teamId, new Set(access.keys()))).map(async ({ coverImage, ...p }) => ({
        ...p,
        access: { role: access.get(p.id)!.role, canShare: access.get(p.id)!.canShare },
        coverImageUrl: coverImage && media ? await media.readUrl(coverImage).catch(() => null) : null,
      })),
    );
  const breached =
    opts.breachCheck ?? (process.env.VITEST || process.env.PASSWORD_BREACH_CHECK === "off" ? false : hibpBreached);

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    if (err instanceof NotFoundError) return c.json({ error: err.message }, 404);
    if (err instanceof ConflictError)
      return c.json({ error: err.message, currentVersion: err.currentVersion }, 409);
    if (err instanceof InvalidTransitionError) return c.json({ error: err.message }, 422);
    if (err instanceof AuthError) return c.json({ error: err.message }, 401);
    if (err instanceof ForbiddenError) return c.json({ error: err.message }, 403);
    if (err instanceof PlanLimitError) return c.json({ error: err.message, limit: err.limit, upgrade: true }, 402);
    // Unique violation, e.g. a client retrying a create with the same id.
    const code = (err as { code?: string; cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;
    if (code === "23505") return c.json({ error: "Already exists" }, 409);
    console.error(err);
    return c.json({ error: "Internal error" }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // Billing. Plan limits apply only once Paddle is set up, so a server without
  // it (local, previews) behaves as before.
  const paddle = opts.paddle === undefined ? (process.env.VITEST ? false : paddleFromEnv()) : opts.paddle;
  const limit = async (teamId: string, what: "editors" | "projects") => {
    if (paddle) await assertCanAdd(db, teamId, what);
  };
  const billing: BillingHooks = billingRoutes(app, db, paddle || null);

  // ------------------------------------------------------------------ auth
  const tokenOf = (c: Context) => {
    const h = c.req.header("Authorization");
    if (h?.startsWith("Bearer ")) return h.slice(7).trim();
    return getCookie(c, SESSION_COOKIE) ?? "";
  };
  const clientKey = (c: Context, email: string) =>
    `${c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? "local"}|${email.toLowerCase()}`;
  const setSessionCookie = (c: Context, s: SignedIn) =>
    setCookie(c, SESSION_COOKIE, s.token, {
      httpOnly: true,
      sameSite: "Lax",
      secure: new URL(c.req.url).protocol === "https:" || c.req.header("x-forwarded-proto") === "https",
      path: "/",
      expires: s.expiresAt,
    });
  const signedIn = async (c: Context, s: SignedIn, wantsToken: boolean) => {
    setSessionCookie(c, s);
    const session = await getSession(db, s.token);
    return c.json({ session, ...(wantsToken ? { token: s.token } : {}) }, 200);
  };

  const appUrl = (c: Context) => (opts.appUrl ?? process.env.APP_URL ?? publicBase(c).origin).replace(/\/+$/, "");
  /** Send an email without failing the request if the provider is down (logged instead). */
  const send = async (mail: Mail) => {
    if (!mailer) return;
    try {
      await mailer(mail);
    } catch (e) {
      console.error("email", e);
    }
  };
  const sendVerification = async (c: Context, user: PublicUser) => {
    const v = await requestEmailVerification(db, user.id);
    if (!v) return;
    await send(
      linkEmail({
        to: v.user.email,
        name: v.user.name,
        subject: "Confirm your email for RiggStudio",
        intro: "Confirm this is your email address, so you can reset your password and get team invites here.",
        button: "Confirm email",
        url: `${appUrl(c)}/verify?token=${encodeURIComponent(v.token)}`,
        outro: `The link works for ${VERIFY_DAYS} days. If you didn't create a RiggStudio account, ignore this email.`,
      }),
    );
  };

  app.post("/auth/signup", async (c) => {
    const input = await body(c, SignUpInput);
    if (!allowAttempt(clientKey(c, input.email))) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    const check = checkPassword(input.password, { email: input.email, name: input.name, teamName: input.teamName });
    if (!check.ok) throw new HTTPException(400, { message: check.problems[0] });
    if (breached && (await breached(input.password)))
      throw new HTTPException(400, {
        message: "This password has appeared in a known data breach. Choose a different one.",
      });
    const joining = input.inviteCode ? await inviteTeamId(db, input.inviteCode) : null;
    if (joining) await limit(joining, "editors");
    const s = await signUp(db, { ...input, userAgent: c.req.header("User-Agent") });
    if (joining) await billing.syncSeats(joining);
    if (s.newTeam && opts.sampleProject === true)
      await seedSampleProject(db, { teamId: s.teamId, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    await sendVerification(c, s.user);
    return signedIn(c, s, input.client === "app");
  });
  app.post("/auth/login", async (c) => {
    const input = await body(c, LogInInput);
    if (!allowAttempt(clientKey(c, input.email))) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    return signedIn(c, await logIn(db, input.email, input.password, c.req.header("User-Agent")), input.client === "app");
  });
  // Sign in with Google. Web: /auth/google → Google → /auth/google/callback
  // sets the session cookie and returns to the app. Mobile app: it passes
  // `client=app`, a `return` URL (its own scheme) and a PKCE `challenge`; the
  // callback hands back a one-time code that /auth/google/exchange swaps for
  // a session token, given the matching verifier.
  const google = opts.google ?? googleFromEnv();
  // PUBLIC_API_URL (e.g. https://app.rigg.design/api) fixes the public address
  // when the API sits behind a proxy that hides the original host.
  const publicApiUrl = process.env.PUBLIC_API_URL ? new URL(process.env.PUBLIC_API_URL) : null;
  const publicBase = (c: Context) => {
    if (publicApiUrl) return { origin: publicApiUrl.origin, prefix: publicApiUrl.pathname.replace(/\/+$/, "") };
    const u = new URL(c.req.url);
    const proto = c.req.header("x-forwarded-proto") ?? u.protocol.replace(":", "");
    const host = c.req.header("x-forwarded-host") ?? c.req.header("host") ?? u.host;
    return { origin: `${proto}://${host}`, prefix: c.req.header("x-api-prefix") ?? "" };
  };
  const callbackUrl = (c: Context) => {
    if (google && google.redirectUri) return google.redirectUri;
    const { origin, prefix } = publicBase(c);
    return `${origin}${prefix}/auth/google/callback`;
  };
  const allowedReturn = (c: Context, ret: string) => {
    try {
      const u = new URL(ret);
      if (APP_SCHEMES.includes(u.protocol)) return true;
      return (u.protocol === "https:" || u.protocol === "http:") && u.origin === publicBase(c).origin;
    } catch {
      return false;
    }
  };
  const withParams = (url: string, params: Record<string, string>) => {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  };
  type GoogleState = { state: string; nonce: string; verifier: string; invite?: string; ret?: string; challenge?: string };

  app.get("/auth/providers", (c) => c.json({ google: !!google, passwordReset: !!mailer, uploads: !!media }));

  // Password reset by email. The answer is the same whether or not the email
  // has an account, so this can't be used to find out who has one.
  app.post("/auth/password/forgot", async (c) => {
    const { email } = await body(c, ForgotInput);
    if (!mailer) throw new HTTPException(503, { message: "Password reset isn't available yet. Contact hey@rigg.design." });
    if (!allowEmail(clientKey(c, email))) throw new HTTPException(429, { message: "Too many requests. Try again in a few minutes." });
    const r = await requestPasswordReset(db, email);
    if (r)
      await send(
        linkEmail({
          to: r.user.email,
          name: r.user.name,
          subject: "Reset your RiggStudio password",
          intro: "Someone asked to reset the password for your RiggStudio account. Choose a new password with the button below.",
          button: "Choose a new password",
          url: `${appUrl(c)}/reset?token=${encodeURIComponent(r.token)}`,
          outro: `The link works once, for ${RESET_MINUTES} minutes. If you didn't ask for this, ignore this email; your password stays the same.`,
        }),
      );
    return c.json({ ok: true });
  });
  app.get("/auth/password/reset/:token", async (c) => {
    const who = await peekPasswordReset(db, c.req.param("token"));
    if (!who) return c.json({ error: "This reset link is invalid or has expired. Ask for a new one." }, 404);
    return c.json(who);
  });
  app.post("/auth/password/reset", async (c) => {
    const input = await body(c, ResetInput);
    const who = await peekPasswordReset(db, input.token);
    if (!who) throw new AuthError("This reset link is invalid or has expired. Ask for a new one.");
    const check = checkPassword(input.password, { email: who.email, name: who.name });
    if (!check.ok) throw new HTTPException(400, { message: check.problems[0] });
    if (breached && (await breached(input.password)))
      throw new HTTPException(400, { message: "This password has appeared in a known data breach. Choose a different one." });
    return signedIn(c, await resetPassword(db, input.token, input.password, c.req.header("User-Agent")), input.client === "app");
  });
  // Email verification links work in any browser, signed in or not.
  app.post("/auth/verify", async (c) => {
    const { token } = await body(c, VerifyInput);
    return c.json({ user: await verifyEmail(db, token) });
  });

  app.get("/auth/google", (c) => {
    if (!google) throw new HTTPException(404, { message: "Sign in with Google isn't set up on this server." });
    // The state cookie must be set on the host Google returns to. When the web
    // app is opened on another host (e.g. rigg.design rather than app.rigg.design),
    // start again on the public host first.
    const fwdHost = c.req.header("x-forwarded-host");
    if (publicApiUrl && fwdHost && fwdHost !== publicApiUrl.host) {
      return c.redirect(`${publicBase(c).origin}${publicBase(c).prefix}/auth/google${new URL(c.req.url).search}`);
    }
    const app_ = c.req.query("client") === "app";
    const ret = c.req.query("return");
    const challenge = c.req.query("challenge");
    if (app_ && (!ret || !allowedReturn(c, ret) || !challenge || challenge.length < 43))
      throw new HTTPException(400, { message: "Missing or invalid return address" });
    const st: GoogleState = {
      state: randomToken(),
      nonce: randomToken(),
      verifier: randomToken(),
      invite: c.req.query("invite")?.slice(0, 200) || undefined,
      ...(app_ ? { ret, challenge } : {}),
    };
    setCookie(c, GOOGLE_COOKIE, Buffer.from(JSON.stringify(st)).toString("base64url"), {
      httpOnly: true,
      sameSite: "Lax",
      secure: publicBase(c).origin.startsWith("https:"),
      path: "/",
      maxAge: 600,
    });
    return c.redirect(authorizeUrl(google, { redirectUri: callbackUrl(c), state: st.state, nonce: st.nonce, verifier: st.verifier }));
  });

  app.get("/auth/google/callback", async (c) => {
    if (!google) throw new HTTPException(404, { message: "Sign in with Google isn't set up on this server." });
    let st: GoogleState | null = null;
    try {
      st = JSON.parse(Buffer.from(getCookie(c, GOOGLE_COOKIE) ?? "", "base64url").toString("utf8")) as GoogleState;
    } catch {
      st = null;
    }
    deleteCookie(c, GOOGLE_COOKIE, { path: "/" });
    const webHome = `${publicBase(c).origin}/`;
    const fail = (message: string) =>
      c.redirect(withParams(st?.ret && allowedReturn(c, st.ret) ? st.ret : webHome, { auth_error: message }));

    const code = c.req.query("code");
    if (!st || !st.state || c.req.query("state") !== st.state) return fail("Google sign-in expired. Try again.");
    if (c.req.query("error") || !code) return fail("Google sign-in was cancelled.");
    let profile;
    try {
      profile = await finishSignIn(google, { code, verifier: st.verifier, redirectUri: callbackUrl(c), nonce: st.nonce });
    } catch (e) {
      console.error("google sign-in", e);
      return fail("Couldn't sign in with Google. Try again.");
    }
    let account;
    const joining = st.invite ? await inviteTeamId(db, st.invite) : null;
    try {
      if (joining) await limit(joining, "editors");
      account = await googleAccount(db, profile, st.invite);
    } catch (e) {
      if (e instanceof AuthError || e instanceof PlanLimitError) return fail(e.message);
      throw e;
    }
    if (joining) await billing.syncSeats(joining);
    if (account.newTeam && opts.sampleProject === true)
      await seedSampleProject(db, { teamId: account.teamId, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    if (st.ret && st.challenge) {
      if (!allowedReturn(c, st.ret)) return fail("Missing or invalid return address");
      return c.redirect(withParams(st.ret, { google_code: await createLoginCode(db, account, st.challenge) }));
    }
    setSessionCookie(c, await openSession(db, account, c.req.header("User-Agent")));
    return c.redirect(webHome);
  });

  app.post("/auth/google/exchange", async (c) => {
    const input = await body(c, GoogleExchangeInput);
    return signedIn(c, await redeemLoginCode(db, input.code, input.verifier, c.req.header("User-Agent")), true);
  });
  app.post("/auth/logout", async (c) => {
    const t = tokenOf(c);
    if (t) await logOut(db, t);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });
  app.get("/auth/invites/:code", async (c) => {
    const info = await describeInvite(db, c.req.param("code"));
    if (!info) return c.json({ error: "This invite link is invalid or has expired." }, 404);
    return c.json(info);
  });

  // Everything below needs a session.
  app.use("*", async (c, next) => {
    const t = tokenOf(c);
    const session = t ? await getSession(db, t) : null;
    if (!session) return c.json({ error: "Please log in." }, 401);
    c.set("session", session);
    c.set("token", t);
    await next();
  });
  const isAdmin = (c: Context<Env>) => c.var.session.role !== "member";
  const requireAdmin = (c: Context<Env>) => {
    if (!isAdmin(c)) throw new ForbiddenError("Only team owners and admins can do that.");
  };
  // Project access: see packages/db/src/sharing.ts for the rules. Records a
  // person can't open look the same as missing ones. Viewers may read, mark
  // things opened or starred, and join live presence; changing anything needs edit.
  const viewer = (c: Context<Env>): Viewer => c.var.session.user;
  // A flowmap's design is let through for viewers too: they may comment (checked in its route).
  const VIEWER_WRITES = /\/(opened|star|live)$|\/options\/[^/]+\/design$/;
  const guard = (what: string, projectOf: (id: string) => Promise<string | null>) => async (c: Context<Env>, next: () => Promise<void>) => {
    const projectId = await projectOf(c.req.param("id")!);
    // Having the address is what "anyone with the link" means, so any visit counts as opening the link.
    const access = projectId ? await projectAccess(db, viewer(c), projectId, true) : null;
    if (!access) throw new NotFoundError(`${what} not found`);
    if (c.req.method !== "GET" && !VIEWER_WRITES.test(c.req.path) && access.role !== "edit")
      throw new ForbiddenError("You can view this project but not edit it. Ask someone who can edit to give you edit access.");
    c.set("access", access);
    await next();
  };
  const ownProject = guard("Project", async (id) => id);
  const ownRoom = guard("Room", (id) => projectOfRoom(db, id));
  const ownOption = guard("Option", (id) => projectOfOption(db, id));
  app.use("/projects/:id/*", ownProject);
  app.use("/projects/:id", ownProject);
  app.use("/rooms/:id/*", ownRoom);
  app.use("/rooms/:id", ownRoom);
  app.use("/options/:id/*", ownOption);
  app.use("/options/:id", ownOption);
  /** The projects this person can open, in any team. */
  const allowedIds = async (c: Context<Env>, edit = false) =>
    new Set([...(await accessibleProjects(db, viewer(c))).values()].filter((a) => !edit || a.role === "edit").map((a) => a.projectId));
  /** What the client needs to know about its own access, sent with a project, room or flowmap. */
  const accessOf = (c: Context<Env>) => ({ role: c.var.access.role, canShare: c.var.access.canShare });

  billing.routes((c) => c.var.session.role !== "member");

  app.get("/auth/me", (c) => c.json(c.var.session));
  app.post("/auth/verify/resend", async (c) => {
    const user = c.var.session.user;
    if (user.emailVerified) return c.json({ ok: true, sent: false });
    if (!mailer) throw new HTTPException(503, { message: "Email isn't set up on this server yet." });
    if (!allowEmail(`verify|${user.id}`)) throw new HTTPException(429, { message: "Too many requests. Try again in a few minutes." });
    await sendVerification(c, user);
    return c.json({ ok: true, sent: true });
  });
  // The questions asked once after sign-up. Answers are saved. With a room
  // type ("Let's create your first design") a project with that room is made,
  // and the reply says where to go: its sketch, flowmap or BOM, whichever
  // they chose to explore first.
  app.post("/me/onboarding", async (c) => {
    const { skipped, ...answers } = await body(c, OnboardingInput);
    const { user, team } = c.var.session;
    let next = "/";
    if (!skipped && answers.roomType) next = firstDesignPath(await createFirstDesign(db, team.id, answers.roomType), answers.explore);
    await saveOnboarding(db, user.id, skipped ? {} : answers);
    return c.json({ session: await getSession(db, c.var.token), next });
  });
  app.post("/auth/team", async (c) => {
    const { teamId } = await body(c, SwitchTeamInput);
    await switchTeam(db, c.var.token, c.var.session.user.id, teamId);
    return c.json(await getSession(db, c.var.token));
  });
  app.post("/auth/invites/:code/accept", async (c) => {
    const joining = await inviteTeamId(db, c.req.param("code"));
    if (joining && !c.var.session.teams.some((t) => t.id === joining)) await limit(joining, "editors");
    await acceptInvite(db, c.var.token, c.var.session.user.id, c.req.param("code"));
    if (joining) await billing.syncSeats(joining);
    return c.json(await getSession(db, c.var.token));
  });

  // ------------------------------------------------------------------ team
  app.get("/team", async (c) => {
    const teamId = c.var.session.team.id;
    return c.json({
      team: c.var.session.team,
      role: c.var.session.role,
      members: await listMembers(db, teamId),
      invites: isAdmin(c) ? await listInvites(db, teamId) : [],
    });
  });
  app.patch("/team", async (c) => {
    requireAdmin(c);
    const { name } = await body(c, TeamInput);
    return c.json(await renameTeam(db, c.var.session.team.id, name));
  });
  app.post("/team/invites", async (c) => {
    requireAdmin(c);
    const input = await body(c, InviteInput);
    if (input.role === "owner" && c.var.session.role !== "owner") throw new ForbiddenError("Only owners can invite owners.");
    await limit(c.var.session.team.id, "editors");
    return c.json(await createInvite(db, c.var.session.team.id, c.var.session.user.id, { role: input.role, email: input.email || undefined }), 201);
  });
  app.delete("/team/invites/:id", async (c) => {
    requireAdmin(c);
    await revokeInvite(db, c.var.session.team.id, c.req.param("id"));
    return c.json({ ok: true });
  });
  app.patch("/team/members/:userId", async (c) => {
    if (c.var.session.role !== "owner") throw new ForbiddenError("Only team owners can change roles.");
    const { role } = await body(c, RoleInput);
    return c.json(await setMemberRole(db, c.var.session.team.id, c.req.param("userId"), role));
  });
  app.delete("/team/members/:userId", async (c) => {
    const target = c.req.param("userId");
    // Anyone can leave; owners and admins can remove others (only owners can remove an owner).
    if (target !== c.var.session.user.id) {
      requireAdmin(c);
      const members = await listMembers(db, c.var.session.team.id);
      if (members.find((m) => m.id === target)?.role === "owner" && c.var.session.role !== "owner")
        throw new ForbiddenError("Only owners can remove an owner.");
    }
    await removeMember(db, c.var.session.team.id, target);
    await billing.syncSeats(c.var.session.team.id);
    return c.json({ ok: true });
  });

  // Catalog
  app.get("/catalog/object-types", (c) => c.json(OBJECT_TYPES));
  // Built-in item and cable types: brand-neutral kinds of equipment with typical ports, no prices.
  app.get("/catalog/item-types", (c) => c.json({ devices: ITEM_TYPES, cables: CABLE_TYPES }));
  // The retired built-in catalog of real products. Not offered in the apps any more; older
  // designs still point at its products, so clients use it to resolve those ids.
  app.get("/catalog/products", async (c) => {
    const category = c.req.query("category");
    const parsed = category ? ProductCategory.safeParse(category) : undefined;
    if (parsed && !parsed.success) throw new HTTPException(400, { message: `Unknown category ${category}` });
    return c.json(await listProducts(db, { category: parsed?.data }));
  });

  // The team's private library: products the team saved to reuse in later designs.
  app.get("/library", async (c) => c.json(await listLibrary(db, c.var.session.team.id)));
  app.put("/library/:id", async (c) => {
    const item = await body(c, Product);
    if (item.id !== c.req.param("id")) throw new HTTPException(400, { message: "Item id does not match the address" });
    return c.json(await saveLibraryItem(db, c.var.session.team.id, item, c.var.session.user.id));
  });
  app.delete("/library/:id", async (c) => {
    await deleteLibraryItem(db, c.var.session.team.id, c.req.param("id"));
    return c.json({ ok: true });
  });

  // The signed-in person's dashboard: files they opened lately, and what they starred.
  app.get("/me/files", async (c) => c.json(await listMyFiles(db, c.var.session.user.id, c.var.session.team.id, await allowedIds(c))));
  // Dashboard search across the team's projects, surveys, flowmaps and what's drawn in them.
  app.get("/search", async (c) => {
    const q = c.req.query("q") ?? "";
    const limit = Math.min(Math.max(Number(c.req.query("limit")) || 8, 1), 500);
    return c.json(await searchTeam(db, c.var.session.team.id, q, await listProducts(db), limit, await allowedIds(c)));
  });
  // The Trash: what's in it is purged for good after 30 days. Purging runs at
  // most once an hour, on the back of ordinary requests (no timer, so it works serverless too).
  let lastPurge = 0;
  const purgeSoon = () => {
    if (Date.now() - lastPurge < 60 * 60 * 1000) return;
    lastPurge = Date.now();
    purgeTrash(db).catch((e) => console.error("trash purge", e));
  };
  app.get("/trash", async (c) => {
    purgeSoon();
    const editable = await allowedIds(c, true);
    return c.json((await listTrash(db, c.var.session.team.id)).filter((t) => editable.has(t.projectId)));
  });
  // Take a file off this person's Recent list.
  app.delete("/me/recent/:kind/:id", async (c) => {
    const kind = z.enum(["project", "survey", "option"]).parse(c.req.param("kind"));
    await clearOpened(db, c.var.session.user.id, kind, c.req.param("id"));
    return c.json({ ok: true });
  });

  // "survey" marks are kept by room id. The team checks above cover every one of these paths.
  const marks = [
    ["projects", "project"],
    ["rooms", "survey"],
    ["options", "option"],
  ] as const;
  for (const [path, kind] of marks) {
    app.post(`/${path}/:id/opened`, async (c) => {
      await markOpened(db, c.var.session.user.id, kind, c.req.param("id"));
      return c.json({ ok: true });
    });
    app.put(`/${path}/:id/star`, async (c) => {
      const { starred } = await body(c, z.object({ starred: z.boolean() }));
      await setStarred(db, c.var.session.user.id, kind, c.req.param("id"), starred);
      return c.json({ ok: true, starred });
    });
    // Move to the Trash, and back. A sketch goes with its room and the room's flowmaps.
    app.post(`/${path}/:id/trash`, async (c) => {
      await moveToTrash(db, kind, c.req.param("id"));
      return c.json({ ok: true });
    });
    app.post(`/${path}/:id/restore`, async (c) => {
      if (kind === "project") {
        const teamId = await teamOfProject(db, c.req.param("id"));
        if (teamId) await limit(teamId, "projects");
      }
      await restoreFromTrash(db, kind, c.req.param("id"));
      return c.json({ ok: true });
    });
  }

  // Projects, rooms, options
  app.get("/projects", async (c) => {
    purgeSoon();
    return c.json(await projectList(c.var.session.team.id, await accessibleProjects(db, viewer(c))));
  });
  // Projects other teams shared with this person (by email, or by link).
  app.get("/shared-projects", async (c) => c.json(await projectList(undefined, await sharedWithMe(db, viewer(c)))));
  /** One project's card, with this person's access. */
  const card = async (c: Context<Env>, id: string) => {
    const access = await projectAccess(db, viewer(c), id);
    return access ? (await projectList(undefined, new Map([[id, access]])))[0] : undefined;
  };
  app.patch("/projects/:id", async (c) => {
    const { name } = await body(c, NameInput);
    await renameProject(db, c.req.param("id"), name);
    return c.json(await card(c, c.req.param("id")));
  });
  // Copies: a whole project, a room (sketch and flowmaps), or a flowmap in its room.
  app.post("/projects/:id/duplicate", async (c) => {
    // A copy goes to the copier's own team, also when the project was shared from another one.
    await limit(c.var.session.team.id, "projects");
    const copy = await duplicateProject(db, c.req.param("id"), newId, c.var.session.team.id);
    return c.json(await card(c, copy.id), 201);
  });
  app.post("/rooms/:id/duplicate", async (c) => c.json(await duplicateRoom(db, c.req.param("id"), newId), 201));
  app.post("/options/:id/duplicate", async (c) => c.json(await duplicateOption(db, c.req.param("id"), newId("opt")), 201));
  app.patch("/options/:id", async (c) => {
    const { name } = await body(c, NameInput);
    return c.json(await renameOption(db, c.req.param("id"), name));
  });
  app.post("/projects", async (c) => {
    const input = await body(c, ProjectInput);
    await limit(c.var.session.team.id, "projects");
    return c.json(await createProject(db, { ...input, id: input.id ?? newId("prj"), teamId: c.var.session.team.id }), 201);
  });
  // A copy of the sample project ("Frankfurt HQ Refit") in the team, to explore.
  app.post("/sample-project", async (c) => {
    await limit(c.var.session.team.id, "projects");
    const id = await seedSampleProject(db, { teamId: c.var.session.team.id, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    return c.json(await card(c, id), 201);
  });
  // Cover image: the browser asks for a signed upload form, sends the file
  // straight to storage, then saves the key here. null goes back to the map snapshot.
  app.post("/projects/:id/cover/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `covers/${c.req.param("id")}/${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_IMAGE_BYTES, ...(await media.uploadForm(key, contentType, MAX_IMAGE_BYTES)) });
  });
  app.put("/projects/:id/cover", async (c) => {
    const id = c.req.param("id");
    const { key } = await body(c, z.object({ key: z.string().max(300).nullable() }));
    if (key !== null) {
      if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
      if (!key.startsWith(`covers/${id}/`) || key.includes("..")) throw new HTTPException(400, { message: "That image doesn't belong to this project." });
      if (!(await media.exists(key))) throw new HTTPException(400, { message: "The upload didn't finish. Try again." });
    }
    const previous = await setProjectCover(db, id, key);
    if (previous && previous !== key && media) await media.remove(previous).catch((e) => console.error("media", e));
    return c.json(await card(c, id));
  });
  app.get("/projects/:id", async (c) =>
    c.json({ ...(await getProjectTree(db, c.req.param("id"), productLookup(await listProducts(db)))), access: accessOf(c) }),
  );

  // Sharing: who has access to a project, and how. Anyone with access can see it; changing it needs edit.
  app.get("/projects/:id/share", async (c) => c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: c.var.access.canShare }));
  app.put("/projects/:id/share", async (c) => {
    const { generalAccess, generalRole } = await body(c, GeneralAccessInput);
    await setGeneralAccess(db, c.req.param("id"), generalAccess, generalRole);
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.post("/projects/:id/share/invites", async (c) => {
    const { emails, role } = await body(c, ShareInviteInput);
    const id = c.req.param("id");
    const added = await inviteToProject(db, id, emails, role, c.var.session.user.id);
    const sharing = await getSharing(db, id);
    const from = c.var.session.user.name || c.var.session.user.email;
    for (const email of added)
      await send(
        linkEmail({
          to: email,
          name: "",
          subject: `${from} shared "${sharing.projectName}" with you`,
          intro: `${from} invited you to ${role === "edit" ? "edit" : "view"} the project "${sharing.projectName}" (${sharing.teamName}) on RiggStudio.`,
          button: "Open the project",
          url: `${appUrl(c)}/projects/${encodeURIComponent(id)}`,
          outro: "New to RiggStudio? Sign up with this email address and confirm it to open the project.",
        }),
      );
    return c.json({ ...sharing, canShare: true });
  });
  app.patch("/projects/:id/share/members/:email", async (c) => {
    const { role } = await body(c, z.object({ role: ProjectRoleInput }));
    await setProjectMemberRole(db, c.req.param("id"), decodeURIComponent(c.req.param("email")), role);
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.delete("/projects/:id/share/members/:email", async (c) => {
    await removeProjectMember(db, c.req.param("id"), decodeURIComponent(c.req.param("email")));
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.post("/projects/:id/rooms", async (c) => {
    const input = await body(c, RoomInput);
    return c.json(await createRoom(db, { ...input, id: input.id ?? newId("rm"), projectId: c.req.param("id") }), 201);
  });
  // Room survey (drawn on mobile)
  app.get("/rooms/:id", async (c) => {
    const room = await getRoom(db, c.req.param("id"));
    if (room.deletedAt) throw new NotFoundError("This sketch is in the Trash. Restore it from the Trash to open it.");
    return c.json({ ...room, access: accessOf(c) });
  });
  app.patch("/rooms/:id", async (c) => {
    const { name, sketchName } = await body(c, RenameRoomInput);
    return c.json(await renameRoom(db, c.req.param("id"), { name, sketchName }));
  });
  app.put("/rooms/:id/survey", async (c) => {
    const { baseVersion, survey } = await body(c, SaveSurveyInput);
    return c.json(await saveSurvey(db, c.req.param("id"), baseVersion, survey));
  });
  app.post("/rooms/:id/survey/status", async (c) => {
    const { status } = await body(c, SurveyStatusInput);
    return c.json(await setSurveyStatus(db, c.req.param("id"), status, c.var.session.user.name));
  });

  // Options: signal flow maps derived from the survey
  app.post("/rooms/:id/options", async (c) => {
    const input = await body(c, OptionInput);
    return c.json(await createOption(db, { ...input, id: input.id ?? newId("opt"), roomId: c.req.param("id") }), 201);
  });

  // Option design documents
  app.get("/options/:id", async (c) => {
    const option = await getOption(db, c.req.param("id"));
    if (option.deletedAt) throw new NotFoundError("This flowmap is in the Trash. Restore it from the Trash to open it.");
    return c.json({ ...option, access: accessOf(c) });
  });
  app.put("/options/:id/design", async (c) => {
    const input = await body(c, SaveDesignInput);
    const { baseVersion, liveId } = input;
    const current = await getOption(db, c.req.param("id"));
    // An app from before products lived in the design drops them on save: keep the stored ones.
    const design = keepProducts(current.design, input.design);
    // People who can view may add and answer comments, and change nothing else.
    if (c.var.access.role === "view") {
      const strip = (d: unknown) => ({ ...(d as Record<string, unknown>), comments: undefined });
      if (!sameJson(strip(current.design), strip(design)))
        throw new ForbiddenError("You can view and comment on this flowmap but not edit it. Ask someone who can edit to give you edit access.");
    }
    const saved = await saveDesign(db, c.req.param("id"), baseVersion, design);
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, liveId ?? null);
    return c.json(saved);
  });
  app.post("/options/:id/status", async (c) => {
    const { status } = await body(c, OptionStatusInput);
    const saved = await setOptionStatus(db, c.req.param("id"), status);
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status });
    return c.json(saved);
  });
  // The site behind a flowmap: the sketch version it is based on and the latest.
  app.get("/options/:id/site", async (c) => {
    const option = await getOption(db, c.req.param("id"));
    const room = await getRoom(db, option.roomId);
    const base = option.basedOnRev ? await getSketchRevision(db, room.id, option.basedOnRev) : null;
    const latest = room.sketchRev ? await getSketchRevision(db, room.id, room.sketchRev) : null;
    return c.json({
      roomId: room.id,
      roomName: room.name,
      sketchName: room.sketchName,
      basedOnRev: option.basedOnRev,
      latestRev: room.sketchRev,
      base,
      latest,
      draft: base ? null : room.survey,
    });
  });
  app.post("/options/:id/reviewed", async (c) => {
    const { rev } = await body(c, ReviewedInput);
    return c.json(await markOptionReviewed(db, c.req.param("id"), rev));
  });
  // Live editing: a one-use ticket to join this map's room over a WebSocket.
  // url null = connect to /api/live on the page's own host (local development).
  app.post("/options/:id/live", (c) => {
    if (!opts.live) return c.json({ ticket: null, url: null });
    const { user } = c.var.session;
    const ticket = opts.live.issueTicket({ id: user.id, name: user.name }, c.req.param("id"));
    return c.json({ ticket, url: opts.liveUrl ?? process.env.LIVE_URL ?? null });
  });

  // Derived views
  app.get("/options/:id/bom", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    const bom = generateBom(option.design, productLookup(catalog));
    if (c.req.query("format") === "csv") {
      c.header("Content-Type", "text/csv; charset=utf-8");
      c.header("Content-Disposition", `attachment; filename="bom-${option.id}.csv"`);
      return c.body(bomToCsv(bom));
    }
    return c.json(bom);
  });
  app.get("/options/:id/issues", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    return c.json(validateDesign(option.design, productLookup(catalog)));
  });

  return app;
}
