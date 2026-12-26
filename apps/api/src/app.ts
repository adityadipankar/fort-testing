import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { flowmapBom, mcpApp } from "./mcp";
import { oauthRoutes } from "./oauth";
import { reportError } from "./sentry";
import { sharedPackages } from "./sharedPackages";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  LIBRARY_ATTRIBUTES,
  VersionInput,
  PackageDoc,
  SHEET_SIZE_IDS,
  defaultPackageFlowmaps,
  packageContent,
  packageParts,
  withCeilingParts,
  withRoomOrder,
  withViewParts,
  withFloorParts,
  packagePlanKeys,
  LengthUnit,
  DEFAULT_SHEET_SIZE,
  OptionStatus,
  SurveyStatus,
  OBJECT_TYPES,
  Product,
  ProductCategory,
  RoomDesign,
  ITEM_TYPES,
  CABLE_TYPES,
  keepConnectors,
  keepCosting,
  freezeCosts,
  freezeSheetCosts,
  keepProducts,
  keepPlaces,
  keepSizes,
  applyPlaces,
  PlacesPatch,
  keepSiteWork,
  keepTiers,
  lockBudget,
  withoutTiers,
  TeamDeviceTypes,
  TeamTiers,
  keepLockedIds,
  bomToCsv,
  generateBom,
  sheetBom,
  productLookup,
  COVER_PICTURES,
  defaultAvatarOf,
  defaultAvatarPath,
  isDefaultAvatarKey,
  emptyDesign,
  validateDesign,
  checkPassword,
  PASSWORD_MAX,
  OnboardingAnswers,
  isCableIdPattern,
  capRight,
  formatMoney,
  choiceChanges,
  choiceTotals,
  completePicks,
  sameOffer,
  FILE_KINDS,
  isPaidRights,
  isPlainSeat,
  seatTypeOf,
  type FileKind,
  type FileRight,
  cleanDomain,
  domainAllowed,
  isDomain,
  MAX_ALLOWED_DOMAINS,
  CABLE_ID_PATTERN_MAX,
  DEFAULT_CABLE_ID_PATTERN,
  CurrencyCode,
  DEFAULT_CURRENCY,
  TaxRate,
  LabourRate,
  PriceStaleDays,
  withoutCosts,
  clientPricing,
  ProjectPricing,
  designImageKeys,
  isSurveyMediaType,
  MediaKind,
  SURVEY_MEDIA_MAX_BYTES,
  SURVEY_MEDIA_PREFIX,
  SURVEY_MEDIA_TYPES,
  surveyMediaKeys,
  ProposalDoc,
  defaultProposalDoc,
  PageFooter,
  PageHeader,
  blockOptionId,
  ProposalInclude,
  PAPER_SIZE_IDS,
  proposalImageKeys,
  STARTER_TEMPLATES,
  BomSheetDoc,
  applyRelink,
  emptyBomSheet,
  linkDiff,
  setLineNotes,
  relinkDiff,
  NotificationPrefs,
  wantsEmail,
  RoomType,
  PLANS,
  diffPricedSnapshots,
  proposalExpired,
  DEFAULT_PROPOSAL_TERMS,
  richPlainText,
  type Comment,
  ADVANCED_EXPORT_FORMATS,
  type PaidFeature,
  CATALOG_TERMS_VERSION,
  BASE_TIER,
  indicativeDesign,
  indicativeProposalDoc,
  nextName,
  tierBlockers,
  shownTiers,
  tierResults,
  addLinkedBom,
  bomView,
  linkedBoms,
  putBomView,
  teamTiers,
  FeedbackInput,
  SeenId,
} from "@signal/core";
import { hibpBreached, type BreachCheck } from "./breach";
import { escapeHtml, feedbackEmail, linkEmail, mailerFromEnv, type Mail, type Mailer } from "./mail";
import { welcomeEmail } from "./welcome";
import { FONT_FORMATS, FONT_TYPES, IMAGE_TYPES, MAX_AVATAR_BYTES, MAX_CANVAS_IMAGE_BYTES, MAX_FONT_BYTES, MAX_IMAGE_BYTES, MAX_PLAN_BYTES, PACKAGE_PLAN_TYPES, mediaFromEnv, safeMediaKey, type DiskMediaStore, type FontFormat, type ImageType, type MediaStore, type PackagePlanType } from "./media";
import type { LiveHub } from "./live";
import { billingRoutes, type BillingHooks } from "./billing";
import { sanitizeSvg } from "./svgSanitize";
import { accounting as makeAccounting, accountingFromEnv, type AccountingConfig } from "./accounting";
import { acceptancesForBilling, invoiceRoutes, toDocFont, type AcceptedForBilling, type DocFontInfo } from "./invoices";
import { paddleFromEnv, type PaddleConfig } from "./paddle";
import { authorizeUrl, finishSignIn, googleFromEnv, randomToken, type GoogleConfig } from "./google";
import { AppleTokenError, appleFromEnv, verifyAppleToken, yes, type AppleConfig } from "./apple";
import {
  AuthError,
  ForbiddenError,
  addFont,
  addNotifications,
  notificationCounts,
  prefsOf,
  usersByEmail,
  avatarKeyFor,
  changeEmail,
  changePassword,
  endSessions,
  fontFileKey,
  getNotificationPrefs,
  listFonts,
  listNotifications,
  listSessions,
  markNotificationsRead,
  newFontId,
  notifyNewComments,
  removePushDevice,
  savePushDevice,
  peopleWithAccess,
  removeFont,
  setAvatar,
  setNotificationPrefs,
  touchSession,
  updateProfile,
  acceptInvite,
  createInvite,
  createLoginCode,
  googleAccount,
  planAccountDeletion,
  deleteAccount,
  appleAccount,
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
  getTeamSettings,
  projectPricing,
  getProjectRow,
  setProjectPricing,
  updateTeamSettings,
  revokeInvite,
  seedSampleProject,
  recordAudit,
  auditTarget,
  listAudit,
  auditToCsv,
  listTeamProjects,
  transferProject,
  handOverProjects,
  defaultHeir,
  type AuditAction,
  type AuditCategory,
  type AuditTargetKind,
  saveOnboarding,
  markTourSeen,
  claimWelcome,
  unclaimWelcome,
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
  autoKeepFlowmapVersion,
  copyFlowmapVersion,
  getFlowmapVersion,
  keepFlowmapVersion,
  labelFlowmapVersion,
  listFlowmapVersions,
  restoreFlowmapVersion,
  InvalidTransitionError,
  NotFoundError,
  createOption,
  createProject,
  createRoom,
  getOption,
  activeProposalLink,
  proposalAcceptance,
  proposalAcceptanceHistory,
  createProposalLink,
  revokeProposalLink,
  proposalLinkByToken,
  acceptProposalLink,
  activeChoiceLink,
  approveChoice,
  choiceAnswersOf,
  choiceLinkByToken,
  ChoiceMovedOnError,
  latestChoiceAnswer,
  recordChoice,
  revokeChoiceLink,
  sendBackChoice,
  sendChoiceOffer,
  ProposalAlreadyAcceptedError,
  teamNameOfProject,
  teamBrandOfProject,
  teamLogoKey,
  projectOfInvoice,
  setTeamLogo,
  createDrawingPackage,
  deleteDrawingPackage,
  deletePackageVersion,
  getDrawingPackage,
  getPackageVersion,
  labelPackageVersion,
  packageChanged,
  savePackageVersion,
  listDrawingPackages,
  projectOfDrawingPackage,
  updateDrawingPackage,
  getProjectTree,
  projectStamp,
  roomVersion,
  getRoom,
  renameRoom,
  saveSurvey,
  setOptionStatus,
  setSurveyStatus,
  listProducts,
  listLibrary,
  importLibraryItems,
  listLibraryUpdates,
  reviewLibraryUpdate,
  LIBRARY_SAVE_LIMIT,
  mergeLibrary,
  CATALOG_PAGE,
  catalogSharingInfo,
  searchCatalog,
  setCatalogSharing,
  setItemPrivate,
  takeFromCatalog,
  IMPORT_LIMIT,
  saveLibraryItem,
  saveLibraryItems,
  deleteLibraryItem,
  listRoomTemplates,
  templateFlowmapDesign,
  listProposals,
  getProposal,
  createProposal,
  updateProposal,
  deleteProposal,
  projectOfProposal,
  listBomSheets,
  getBomSheet,
  createBomSheet,
  updateBomSheet,
  deleteBomSheet,
  projectOfBomSheet,
  saveRoomAsTemplate,
  createRoomFromTemplate,
  createOptionFromTemplate,
  renameRoomTemplate,
  deleteRoomTemplate,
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
  moveRoom,
  duplicateOption,
  setStarred,
  PlanLimitError,
  assertCanAdd,
  assertFeature,
  countNewProposal,
  teamHasFeature,
  uncountNewProposal,
  platformInsights,
  usersCsv,
  INSIGHT_RANGES,
  type InsightRange,
  inviteTeamId,
  inviteFor,
  memberSeat,
  setMemberSeat,
  setSeatRequest,
  teamOfProject,
  createApprovalLink,
  listApprovalLinks,
  revokeApprovalLink,
  getApprovalReview,
  decideApproval,
  ApprovalClosedError,
  createApiKey,
  listApiKeys,
  revokeApiKey,
  teamOfApiKey,
  listWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  rotateWebhookSecret,
  listDeliveries,
  redeliver,
  enqueueWebhookEvent,
  webhookSubject,
  WEBHOOK_EVENTS,
  WEBHOOK_CHANGED_DELAY_MS,
  apiListProjects,
  apiGetProject,
  apiGetRoom,
  apiGetFlowmap,
  type WebhookEvent,
  type Db,
  builtInLogo,
  demoSignIn,
  getTeamBilling,
  teamOverview,
  endLinkSharing,
  setMemberRights,
  snapshotSketch,
} from "@signal/db";
import { webhookUrlProblem } from "./webhooks";
import { createPusher, pushFromEnv, type PushTransport } from "./push";
import { isBudgetProposal, applyChoice, proposalChoiceOffer, proposalPricedSnapshot, renderProposal, richHtml, type ProposalDocInput } from "@signal/report";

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
  type: RoomType.optional(),
  description: z.string().optional(),
  surveyedBy: z.string().optional(),
  assignedTo: z.string().optional(),
});
const NameInput = z.object({ name: z.string().trim().min(1).max(200) });
const LibraryImportInput = z.object({
  source: z.string().trim().min(1).max(120),
  fileName: z.string().trim().max(200).optional(),
  items: z.array(Product).max(IMPORT_LIMIT),
});
const LibrarySaveInput = z.object({
  items: z.array(Product).max(LIBRARY_SAVE_LIMIT).default([]),
  remove: z.array(z.string().min(1).max(100)).max(LIBRARY_SAVE_LIMIT).default([]),
});
const MoveInput = z.object({ projectId: z.string().min(1).max(100) });
/** A built-in starter template's name, by its id ("starter:<id>"). */
const templateName = (id: string) => STARTER_TEMPLATES.find((t) => t.id === id)?.name;
const FromTemplateInput = z.object({ templateId: z.string().min(1).max(100), name: z.string().trim().max(200).optional() });
/**
 * A file made on the device: "pdf", "csv"…, and which one ("bom", "proposal", "survey-report"…).
 * `advanced`: made with the Advanced… export settings, which is a paid feature whatever the format.
 */
const ExportedInput = z.object({ format: z.string().trim().min(1).max(20), what: z.string().trim().max(40).optional(), advanced: z.boolean().optional() });
const RenameRoomInput = z
  .object({ name: z.string().trim().min(1).max(200).optional(), sketchName: z.string().trim().min(1).max(200).optional(), type: RoomType.optional() })
  .refine((v) => v.name !== undefined || v.sketchName !== undefined || v.type !== undefined, { message: "Give a name, a sketchName or a type." });
/** places: the app knows walls and ceiling heights, so one it leaves out was cleared (core keepPlaces). Older apps drop them. */
const KnowsPlaces = z.literal(true).optional();
/** The same for who supplies and installs a device and what it needs on site (core keepSiteWork). */
const KnowsSiteWork = z.literal(true).optional();
/** The same for the connectors set on ports (core keepConnectors). */
const KnowsConnectors = z.literal(true).optional();
/** The same for how big products are and where a device's other units go (core keepSizes). */
const KnowsSizes = z.literal(true).optional();
const SaveSurveyInput = z.object({ baseVersion: z.number().int().positive(), survey: RoomDesign, places: KnowsPlaces, siteWork: KnowsSiteWork, connectors: KnowsConnectors, sizes: KnowsSizes });
const SurveyStatusInput = z.object({ status: SurveyStatus });
/** templateId: start from a built-in starter ("starter:<id>") or a team template instead of the sketch. */
const OptionInput = z.object({ id: ClientId, name: z.string().min(1), templateId: z.string().min(1).max(100).optional() });
/** liveId: the saver's live connection, so its own save isn't echoed back to it. */
const VersionLabelInput = z.object({ name: z.string().trim().max(120), description: z.string().trim().max(2000).default("") });
const SaveVersionInput = VersionLabelInput.extend({ name: z.string().trim().min(1).max(120) });
const RestoreVersionInput = z.object({ liveId: z.string().max(40).optional() });
const CopyVersionInput = z.object({ name: z.string().trim().max(200).optional() });
const SaveDesignInput = z.object({ baseVersion: z.number().int().positive(), design: RoomDesign, liveId: z.string().max(40).optional(), places: KnowsPlaces, siteWork: KnowsSiteWork, connectors: KnowsConnectors, sizes: KnowsSizes });
const OptionStatusInput = z.object({ status: OptionStatus });
const ReviewedInput = z.object({ rev: z.number().int().positive().optional() });
const ApprovalLinkInput = z.object({
  clientName: z.string().trim().max(100).optional(),
  clientEmail: z.union([z.string().trim().toLowerCase().email().max(254), z.literal("")]).optional(),
  /** Email the link to clientEmail. */
  send: z.boolean().optional(),
  /** A note to the client in that email. */
  message: z.string().trim().max(1000).optional(),
});
const DecisionInput = z.object({
  decision: z.enum(["approved", "changes_requested"]),
  name: z.string().trim().min(1, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  comment: z.string().trim().max(4000).optional(),
}).refine((d) => d.decision === "approved" || !!d.comment, { message: "Say what you'd like changed", path: ["comment"] });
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
const DeleteAccountInput = z.object({ confirm: z.string().max(20) });
const AppleSignInInput = z.object({
  identityToken: z.string().min(1).max(8000),
  nonce: z.string().min(16).max(200),
  name: z.string().trim().max(100).optional(),
  inviteCode: z.string().max(200).optional(),
});
const LogInInput = z.object({ email: Email, password: z.string().min(1).max(200), client: z.literal("app").optional() });
const ForgotInput = z.object({ email: Email });
const ResetInput = z.object({ token: z.string().min(1).max(200), password: Password, client: z.literal("app").optional() });
const VerifyInput = z.object({ token: z.string().min(1).max(200) });
const SwitchTeamInput = z.object({ teamId: z.string().min(1) });
const OnboardingInput = OnboardingAnswers.extend({ skipped: z.boolean().optional() });
const Seat = z.enum(["editor", "viewer"]);
const Right = z.enum(["edit", "view", "none"]);
const RightsInput = z.object({ sketch: Right, flowmap: Right, bom: Right, proposal: Right });
const InviteInput = z.object({ role: Role.default("member"), seat: Seat.default("editor"), rights: RightsInput.optional(), email: z.union([Email, z.literal("")]).optional() });
const SeatInput = z.object({ seat: Seat });
const SeatRequestInput = z.object({ asked: z.boolean() });
const RoleInput = z.object({ role: Role });
const TeamInput = z.object({ name: z.string().trim().min(1).max(100) });
const ApiKeyInput = z.object({ name: z.string().trim().min(1, "Name the key").max(100) });
const WebhookEventsInput = z
  .array(z.enum(["*", ...WEBHOOK_EVENTS]))
  .min(1, "Pick at least one event")
  .max(20)
  .transform((e) => [...new Set(e)]);
const WebhookInput = z.object({
  url: z.string().trim().min(1, "Enter the URL").max(2000),
  description: z.string().trim().max(200).optional(),
  events: WebhookEventsInput,
});
const WebhookUpdateInput = z.object({
  url: z.string().trim().min(1).max(2000).optional(),
  description: z.string().trim().max(200).optional(),
  events: WebhookEventsInput.optional(),
  active: z.boolean().optional(),
});
const TeamSettingsInput = z.object({
  allowedDomains: z
    .array(z.string().transform(cleanDomain).refine(isDomain, "Enter a domain like acme.com"))
    .max(MAX_ALLOWED_DOMAINS, `Up to ${MAX_ALLOWED_DOMAINS} domains`)
    .transform((d) => [...new Set(d)])
    .nullable()
    .optional(),
  linkSharing: z.boolean().nullable().optional(),
  documentFont: z.string().trim().max(80).nullable().optional(),
  proposalHeader: PageHeader.nullable().optional(),
  proposalFooter: PageFooter.nullable().optional(),
  drawingPaper: z.enum(SHEET_SIZE_IDS).nullable().optional(),
  cableIdPattern: z
    .string()
    .trim()
    .refine((p) => p === "" || isCableIdPattern(p), `Use one run of # for the number, up to ${CABLE_ID_PATTERN_MAX} characters, e.g. C-###`)
    .nullable()
    .optional(),
  currency: CurrencyCode.nullable().optional(),
  exchangeRates: z
    .record(CurrencyCode, z.number().positive().max(1e9))
    .refine((r) => Object.keys(r).length <= 50, "Up to 50 exchange rates")
    .nullable()
    .optional(),
  taxRates: z
    .array(TaxRate)
    .max(20)
    .refine((ts) => new Set(ts.map((t) => t.id)).size === ts.length, "Each tax rate needs its own id")
    .nullable()
    .optional(),
  markupPercent: z.number().min(0).max(1000).nullable().optional(),
  minMarginPercent: z.number().min(0).max(99).nullable().optional(),
  priceStaleDays: PriceStaleDays.nullable().optional(),
  tiers: TeamTiers.nullable().optional(),
  deviceTypes: TeamDeviceTypes.nullable().optional(),
  labourRates: z
    .array(LabourRate)
    .max(20)
    .refine((rs) => new Set(rs.map((r) => r.id)).size === rs.length, "Each labor rate needs its own id")
    .nullable()
    .optional(),
});

export const SESSION_COOKIE = "signal_session";

/** Which webhook event, if any, an audit log line sends. */
const WEBHOOK_FOR_AUDIT: Partial<Record<AuditAction, (d: Record<string, unknown>) => WebhookEvent | WebhookEvent[]>> = {
  // sketch.submitted is the deprecated name, still sent to endpoints that ask for it.
  "sketch.version_created": () => ["sketch.version_created", "sketch.submitted"],
  "flowmap.approved": () => "flowmap.approved",
  "flowmap.client_approved": () => "flowmap.approved",
  "flowmap.client_changes_requested": () => "flowmap.changes_requested",
  "flowmap.status_changed": (d) => (d.to === "bom_review" ? "flowmap.submitted" : "flowmap.changed"),
  "flowmap.unapproved": () => "flowmap.changed",
  "flowmap.renamed": () => "flowmap.changed",
};

type Env = { Variables: { session: SessionInfo; token: string; access: ProjectAccess; baseRole?: "edit" | "view" } };

/**
 * Which kind of file a request is about, for seat types (see capRight): BOM
 * sheets and a flowmap's BOM are "bom"; a flowmap's document, saved from its
 * editor and from its linked BOM page alike, is either; rooms are sketches.
 * null: the project itself (tree, sharing, cover…), which seat types don't limit.
 */
function fileKindOf(method: string, path: string): FileKind | "flowmap_or_bom" | null {
  if (/^\/bom-sheets\//.test(path) || /^\/projects\/[^/]+\/bom-sheets$/.test(path) || /^\/options\/[^/]+\/bom$/.test(path)) return "bom";
  if (/^\/proposals\//.test(path) || /^\/projects\/[^/]+\/proposals$/.test(path) || /^\/rooms\/[^/]+\/quick-proposal(\/preview)?$/.test(path)) return "proposal";
  if (/^\/drawing-packages\//.test(path) || /^\/projects\/[^/]+\/drawing-packages$/.test(path)) return "flowmap";
  if (/^\/options\/[^/]+\/(design|live|people)$/.test(path) || (method === "GET" && /^\/options\/[^/]+$/.test(path))) return "flowmap_or_bom";
  if (/^\/options\//.test(path) || /^\/rooms\/[^/]+\/options$/.test(path)) return "flowmap";
  if (/^\/rooms\//.test(path) || /^\/projects\/[^/]+\/rooms(\/from-template)?$/.test(path)) return "sketch";
  return null;
}
const RIGHT_RANK: Record<FileRight, number> = { none: 0, view: 1, edit: 2 };
const betterRight = (a: FileRight, b: FileRight): FileRight => (RIGHT_RANK[a] >= RIGHT_RANK[b] ? a : b);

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

/**
 * Whether this server may sign visitors in as the demo account: only a Vercel
 * preview build that runs on its own throwaway in-memory database. Production,
 * development and any server with a real database answer false, whatever else
 * is set.
 */
export function previewDemoLogin(env: Record<string, string | undefined>): boolean {
  const db = env.DATABASE_URL ?? env.POSTGRES_URL ?? "memory://";
  return env.VERCEL_ENV === "preview" && db === "memory://" && env.NODE_ENV !== "development";
}

export interface AppOptions {
  /**
   * Push invoices to QuickBooks Online / Xero (see accounting.ts). Defaults to
   * the QUICKBOOKS_* / XERO_* / ACCOUNTING_TOKEN_KEY env; false or unset leaves it off.
   */
  accounting?: AccountingConfig | false;
  /** Acceptances of a proposal with their priced snapshots, for invoicing (tests). Defaults to the stored acceptances. */
  acceptances?: (proposalId: string) => Promise<AcceptedForBilling[]>;
  /**
   * Sign visitors in as the demo account with POST /auth/demo (preview builds
   * only; see previewDemoLogin). Off unless set, and off whenever
   * previewDemoLogin(process.env) is false, so production can never turn it on.
   */
  demoLogin?: boolean;
  /** The environment the demo check reads (tests pass their own); defaults to process.env. */
  env?: Record<string, string | undefined>;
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
  /**
   * The part of the Rigg catalog teams opt in to share (core
   * sharedCatalog.ts). Off unless SHARED_CATALOG=on: the consent wording and
   * terms need Aditya's and a lawyer's yes before anyone sees them.
   */
  sharedCatalog?: boolean;
  /** Sign in with Google. Defaults to GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET; off when unset. */
  google?: GoogleConfig | false;
  /** Sign in with Apple (default: from APPLE_BUNDLE_IDS / APPLE_SIGN_IN). */
  apple?: AppleConfig | false;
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
  /**
   * Sends queued webhook deliveries (see webhooks.ts); told to look when an
   * event is queued. Without one, deliveries wait for a server that has one.
   */
  webhooks?: { kick(): unknown };
  /** Let webhook URLs be http:// or private addresses (development and tests; WEBHOOK_ALLOW_PRIVATE=1). */
  allowPrivateWebhooks?: boolean;
  /**
   * RiggStudio's own staff, who may open the admin dashboard (sign-ups,
   * paying teams, revenue across every team). Defaults to ADMIN_EMAILS,
   * comma-separated. Their email must be verified.
   */
  adminEmails?: string[];
  /**
   * Emails left out of the admin dashboard's numbers by default (staff and
   * test accounts): the admin emails, plus INTERNAL_EMAILS, comma-separated,
   * where "@domain" matches a whole domain.
   */
  internalEmails?: string[];
  /**
   * Push notifications to Rigg Survey (see push.ts). Defaults to APNs/FCM keys
   * from the environment; false or no keys leaves pushes off (the inbox still fills).
   */
  push?: PushTransport | false;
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
/** Content types for local /dev-media files, by extension (browsers won't draw an SVG served as text). */
const DEV_MEDIA_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  // Survey media from Rigg Survey.
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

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
  const pusher = createPusher(db, opts.push === false ? null : (opts.push ?? pushFromEnv()), (e) => reportError(e, { job: "push" }));
  /** Put notifications in inboxes and push them to phones, as each person's settings allow. */
  const notify = async (rows: Parameters<typeof addNotifications>[1]) => pusher.notify(await addNotifications(db, rows));
  const media = opts.media === false ? null : (opts.media ?? (process.env.VITEST ? null : mediaFromEnv()));
  // Local development: uploads go to a folder through the API (MEDIA_DIR), in place of S3.
  if (media && "dir" in media) {
    const dir = (media as DiskMediaStore).dir;
    app.post("/dev-media", async (c) => {
      const form = await c.req.formData();
      const key = String(form.get("key") ?? "");
      const f = form.get("file");
      if (!safeMediaKey(key) || !(f instanceof File)) return c.json({ error: "Bad upload" }, 400);
      await mkdir(dirname(join(dir, key)), { recursive: true });
      await writeFile(join(dir, key), Buffer.from(await f.arrayBuffer()));
      return c.body(null, 204);
    });
    app.get("/dev-media/*", async (c) => {
      const key = decodeURIComponent(c.req.path.replace(/^.*?\/dev-media\//, ""));
      if (!safeMediaKey(key)) return c.json({ error: "Not found" }, 404);
      const data = await readFile(join(dir, key)).catch(() => null);
      if (!data) return c.json({ error: "Not found" }, 404);
      const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
      const type = DEV_MEDIA_TYPES[ext] ?? "application/octet-stream";
      return c.body(data, 200, { "content-type": type, "x-content-type-options": "nosniff" });
    });
  }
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

  /**
   * Webhooks: queue an event about a sketch (by room id) or flowmap for every
   * endpoint of its team that wants it. "changed" events wait a little and
   * fold into one, so a burst of saves sends one. Never fails the request.
   */
  const emit = async (kind: "sketch" | "flowmap", id: string, type: WebhookEvent, u: Who | null, details?: Record<string, unknown>) => {
    try {
      const subject = await webhookSubject(db, kind, id);
      if (!subject) return;
      const changed = type.endsWith(".changed");
      const extra = details && !changed ? Object.fromEntries(Object.entries(details).filter(([k]) => ["from", "to", "version", "comment"].includes(k))) : {};
      const n = await enqueueWebhookEvent(
        db,
        subject.teamId,
        type,
        { ...subject.data, ...(u ? { actor: { name: u.name, email: u.email } } : {}), ...extra },
        { subject: `${kind}:${id}`, fold: changed, delayMs: changed ? WEBHOOK_CHANGED_DELAY_MS : 0 },
      );
      if (n && !changed) opts.webhooks?.kick();
    } catch (e) {
      console.error("webhooks", e);
      reportError(e, { job: "webhooks" });
    }
  };

  /**
   * The audit log. A line that fails to save is logged to the console, and
   * never fails what the person did.
   */
  type Who = { id: string; name: string; email: string };
  const who = (u: Who): Who => ({ id: u.id, name: u.name, email: u.email });
  const audit = {
    /** Something done to a project, a sketch (by room id) or a flowmap: logged in the project's team. */
    item: async (u: Who, kind: "project" | "sketch" | "flowmap", id: string, action: AuditAction, details?: Record<string, unknown>) => {
      try {
        const t = await auditTarget(db, kind, id);
        if (t) await recordAudit(db, { ...t, actor: who(u), action, details });
      } catch (e) {
        console.error("audit", e);
      }
      const event = WEBHOOK_FOR_AUDIT[action]?.(details ?? {});
      if (event && kind !== "project") for (const e of [event].flat()) await emit(kind, id, e, u, details);
    },
    /** Something done to the team itself. */
    team: async (teamId: string, u: Who, action: AuditAction, target: { kind: AuditTargetKind; id?: string; name?: string }, details?: Record<string, unknown>) => {
      try {
        await recordAudit(db, { teamId, actor: who(u), action, target, details });
      } catch (e) {
        console.error("audit", e);
      }
    },
  };

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    if (err instanceof NotFoundError) return c.json({ error: err.message }, 404);
    if (err instanceof ConflictError)
      return c.json({ error: err.message, currentVersion: err.currentVersion }, 409);
    if (err instanceof InvalidTransitionError) return c.json({ error: err.message }, 422);
    if (err instanceof AuthError) return c.json({ error: err.message }, 401);
    if (err instanceof ForbiddenError) return c.json({ error: err.message }, 403);
    if (err instanceof PlanLimitError) return c.json({ error: err.message, limit: err.limit, upgrade: true }, 402);
    if (err instanceof ApprovalClosedError) return c.json({ error: err.message, state: err.state }, 409);
    // Unique violation, e.g. a client retrying a create with the same id.
    const code = (err as { code?: string; cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;
    if (code === "23505") return c.json({ error: "Already exists" }, 409);
    console.error(err);
    const session = (c as Context<Env>).get("session") as SessionInfo | undefined;
    reportError(err, { route: c.req.routePath, method: c.req.method, userId: session?.user.id });
    return c.json({ error: "Internal error" }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // Billing. Plan limits apply only once Paddle is set up, so a server without
  // it (local, previews) behaves as before.
  const paddle = opts.paddle === undefined ? (process.env.VITEST ? false : paddleFromEnv()) : opts.paddle;
  const limit = async (teamId: string, what: "editors" | "projects") => {
    if (paddle && paddle.enforceLimits) await assertCanAdd(db, teamId, what);
  };
  /** A paid-only feature (see PAID_FEATURES in core) is used for something new. */
  const limitFeature = async (teamId: string, feature: PaidFeature) => {
    if (paddle && paddle.enforceLimits) await assertFeature(db, teamId, feature);
  };
  /** Whether a paid-only feature is open to the team (always, while limits are off). */
  const featureOpen = async (teamId: string, feature: PaidFeature) => !(paddle && paddle.enforceLimits) || (await teamHasFeature(db, teamId, feature));
  /**
   * Makes a new proposal, counted against the team's monthly allowance (the
   * calendar month in UTC). Over it, nothing is made and PlanLimitError says
   * when the allowance starts again. Given back if making it fails.
   */
  const withProposalAllowance = async <T>(projectId: string, make: () => Promise<T>): Promise<T> => {
    const teamId = await teamOfProject(db, projectId);
    if (!teamId) return make();
    const now = new Date();
    await countNewProposal(db, teamId, !!(paddle && paddle.enforceLimits), now);
    try {
      return await make();
    } catch (e) {
      await uncountNewProposal(db, teamId, now).catch(() => undefined);
      throw e;
    }
  };
  /** Joining by an invite that gives an editor seat needs a free editor seat on the plan; viewer seats are always free. */
  const limitJoin = async (code: string) => {
    const inv = await inviteFor(db, code);
    if (inv?.editor) await limit(inv.teamId, "editors");
  };
  const billing: BillingHooks = billingRoutes(app, db, paddle || null);
  // Invoicing (invoices.ts): stages of accepted proposals, change orders, payments recorded by hand, accounting export.
  // The team's typeface for proposals and invoices (Settings › Team fonts), if it
  // chose one. Signed-in pages read each file from /team/fonts/:id/file; pages a
  // client opens get the files inlined, so nothing on them needs a session.
  const fontData = new Map<string, string>();
  const docFontOf = async (teamId: string | null, embed: boolean): Promise<DocFontInfo | null> => {
    if (!teamId) return null;
    const family = (await getTeamSettings(db, teamId)).documentFont;
    if (!family) return null;
    const files = (await listFonts(db, teamId)).filter((f) => f.family === family);
    if (!files.length) return null;
    const faces = await Promise.all(
      files.map(async (f) => {
        const face = { id: f.id, weight: f.weight, style: f.style, format: f.format };
        if (!embed) return face;
        if (!media) return null;
        let url = fontData.get(f.fileKey);
        if (!url) {
          const res = await fetch(await media.readUrl(f.fileKey)).catch(() => null);
          if (!res?.ok) return null;
          url = `data:${FONT_TYPES[f.format as FontFormat]};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
          if (fontData.size > 50) fontData.clear();
          fontData.set(f.fileKey, url);
        }
        return { ...face, url };
      }),
    );
    const ok = faces.filter((f): f is NonNullable<typeof f> => !!f);
    return ok.length ? { family, faces: ok } : null;
  };
  const books = makeAccounting({
    db,
    config: opts.accounting === undefined ? (process.env.VITEST ? false : accountingFromEnv()) : opts.accounting,
    enforcePlans: !!(paddle && paddle.enforceLimits),
    appUrl: (c) => appUrl(c),
    publicBase: (c) => publicBase(c),
    audit,
  });
  /** A link to a team's logo: the demo company's is built in, the rest are in storage. */
  const readLogo = async (key: string | null) => builtInLogo(key) ?? (key && media ? await media.readUrl(key).catch(() => null) : null);
  const invoicing = invoiceRoutes(app, {
    accounting: books,
    docFont: docFontOf,
    db,
    body,
    audit,
    send: (m) => send(m),
    appUrl: (c) => appUrl(c),
    logoUrl: async (teamId) => {
      return readLogo(await teamLogoKey(db, teamId));
    },
    enforcePlans: !!(paddle && paddle.enforceLimits),
    acceptances: opts.acceptances ?? (async (proposalId) => acceptancesForBilling(await proposalAcceptanceHistory(db, proposalId))),
    allowedProjects: (c, edit) => allowedIds(c as unknown as Context<Env>, edit),
    invoiceSources: async (projectId) => {
      const [tree, sheets, pricing] = await Promise.all([getProjectTree(db, projectId, productLookup(await listProducts(db))), listBomSheets(db, projectId), projectPricing(db, projectId)]);
      return {
        flowmaps: tree.rooms.flatMap((r) => r.options.map((o) => ({ id: o.id, name: o.name, room: r.name, bomName: o.bomName, moreBoms: o.moreBoms, total: o.grandTotal }))),
        sheets: await Promise.all(
          sheets.map(async (s) => {
            const full = await getBomSheet(db, s.id);
            return { id: s.id, name: s.name, lineCount: s.lineCount, total: sheetBom(full.doc, pricing).grandTotal };
          }),
        ),
      };
    },
    sourceBom: async (projectId, kind, id, bomId) => {
      const pricing = await projectPricing(db, projectId);
      if (kind === "sheet") {
        const sheet = await getBomSheet(db, id).catch(() => null);
        return sheet && sheet.projectId === projectId ? { title: sheet.name, bom: sheetBom(sheet.doc, pricing) } : null;
      }
      if ((await projectOfOption(db, id)) !== projectId) return null;
      const option = await getOption(db, id).catch(() => null);
      if (!option || option.deletedAt) return null;
      const room = (await getProjectTree(db, projectId)).rooms.find((r) => r.id === option.roomId)?.name;
      const other = kind === "bom" ? bomId : undefined;
      if (other && !option.design.moreBoms?.some((b) => b.id === other)) return null;
      const design = bomView(option.design, other);
      const name = kind === "bom" && design.bom?.name ? design.bom.name : option.name;
      return { title: room ? `${room} · ${name}` : name, bom: generateBom(design, productLookup(await listProducts(db)), pricing) };
    },
  });

  // ------------------------------------------------------------------ auth
  const tokenOf = (c: Context) => {
    const h = c.req.header("Authorization");
    if (h?.startsWith("Bearer ")) return h.slice(7).trim();
    return getCookie(c, SESSION_COOKIE) ?? "";
  };
  /** "City, Country" from Vercel's or Cloudflare's geo headers, when the request came through one. */
  const geoOf = (c: Context) => {
    const city = c.req.header("x-vercel-ip-city");
    const country = c.req.header("x-vercel-ip-country") || c.req.header("cf-ipcountry") || "";
    return [city ? decodeURIComponent(city) : "", country].filter(Boolean).join(", ");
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
      reportError(e, { job: "email" });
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

  /** The welcome email, once someone has both confirmed their address and been through the questions. Never fails the request. */
  const sendWelcome = async (c: Context, userId: string) => {
    if (!mailer) return;
    const w = await claimWelcome(db, userId);
    if (!w) return;
    try {
      await mailer(welcomeEmail({ to: w.email, name: w.name, designPath: w.designPath, appUrl: appUrl(c) }));
    } catch (e) {
      console.error("welcome email", e);
      reportError(e, { job: "welcome email" });
      await unclaimWelcome(db, userId);
    }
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
    if (input.inviteCode) await limitJoin(input.inviteCode);
    const s = await signUp(db, { ...input, userAgent: c.req.header("User-Agent") });
    if (joining) await billing.syncSeats(joining);
    if (s.newTeam && opts.sampleProject === true)
      await seedSampleProject(db, { teamId: s.teamId, ownerId: s.user.id, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    if (!s.newTeam) await audit.team(s.teamId, s.user, "team.member_joined", { kind: "member", id: s.user.id, name: s.user.name || s.user.email });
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
  const apple = opts.apple ?? appleFromEnv();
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

  // Preview builds: open the app as the demo account, without signing up. Both
  // the option and the environment check must agree, so production never can.
  const demoLogin = opts.demoLogin === true && previewDemoLogin(opts.env ?? process.env);
  app.post("/auth/demo", async (c) => {
    if (!demoLogin) throw new NotFoundError("Not found");
    return signedIn(c, await demoSignIn(db, c.req.header("User-Agent")), false);
  });
  app.get("/auth/providers", (c) => c.json({ google: !!google, apple: !!apple, ...(apple && apple.web ? { appleWeb: apple.web } : {}), passwordReset: !!mailer, uploads: !!media, demo: demoLogin }));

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
    const user = await verifyEmail(db, token);
    await sendWelcome(c, user.id);
    return c.json({ user });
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
    if (c.req.query("error") || !code) return fail("Google sign-in was canceled.");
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
      if (st.invite) await limitJoin(st.invite);
      account = await googleAccount(db, profile, st.invite);
    } catch (e) {
      if (e instanceof AuthError || e instanceof PlanLimitError || e instanceof ForbiddenError) return fail(e.message);
      throw e;
    }
    if (joining) await billing.syncSeats(joining);
    if (account.newTeam && opts.sampleProject === true)
      await seedSampleProject(db, { teamId: account.teamId, ownerId: account.user.id, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    if (st.invite) await audit.team(account.teamId, account.user, "team.member_joined", { kind: "member", id: account.user.id, name: account.user.name || account.user.email });
    if (st.ret && st.challenge) {
      if (!allowedReturn(c, st.ret)) return fail("Missing or invalid return address");
      return c.redirect(withParams(st.ret, { google_code: await createLoginCode(db, account, st.challenge) }));
    }
    setSessionCookie(c, await openSession(db, account, c.req.header("User-Agent")));
    // Tells the web app's analytics whether this was a sign-up or a sign-in (it removes the parameter).
    return c.redirect(withParams(webHome, { signed_in: account.created ? "google_signup" : "google" }));
  });

  // Sign in with Apple (iOS app): the identity token Apple gave the app, the
  // raw nonce it hashed into the request, and the name Apple shares only on
  // the first sign-in. Same account rules as Google.
  app.post("/auth/apple", async (c) => {
    if (!apple) throw new HTTPException(404, { message: "Sign in with Apple isn't set up on this server." });
    const input = await body(c, AppleSignInInput);
    let claims;
    try {
      claims = await verifyAppleToken(apple, input.identityToken, input.nonce);
    } catch (e) {
      if (e instanceof AppleTokenError) throw new HTTPException(401, { message: "Couldn't sign in with Apple. Try again." });
      throw e;
    }
    const joining = input.inviteCode ? await inviteTeamId(db, input.inviteCode) : null;
    if (input.inviteCode) await limitJoin(input.inviteCode);
    const email = claims.email && yes(claims.email_verified ?? true) ? claims.email : undefined;
    const account = await appleAccount(db, { sub: claims.sub, email, name: input.name ?? "" }, input.inviteCode);
    if (joining) await billing.syncSeats(joining);
    if (account.newTeam && opts.sampleProject === true)
      await seedSampleProject(db, { teamId: account.teamId, ownerId: account.user.id, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    if (input.inviteCode) await audit.team(account.teamId, account.user, "team.member_joined", { kind: "member", id: account.user.id, name: account.user.name || account.user.email });
    return signedIn(c, await openSession(db, account, c.req.header("User-Agent")), true);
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

  // ------------------------------------------------- client approval links
  // A client opens /review/<token> without an account, sees the frozen
  // flowmap and approves it or asks for changes. Who decided, from where and
  // when goes on the link and into the team's audit log.
  const allowDecision = limiter(20, 15 * 60 * 1000);
  const clientIp = (c: Context) =>
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip")?.trim() || c.req.header("cf-connecting-ip")?.trim() || "";
  app.get("/review/:token", async (c) => {
    const review = await getApprovalReview(db, c.req.param("token"));
    if (!review) return c.json({ error: "This link is invalid. Check you copied all of it, or ask the team for a new one." }, 404);
    // Clients see prices, never what things cost the team or its margins.
    const s = review.snapshot;
    return c.json({
      ...review,
      snapshot: {
        ...s,
        room: { ...s.room, survey: withoutCosts(s.room.survey) },
        flowmap: { ...s.flowmap, design: withoutCosts(withoutTiers(s.flowmap.design)) },
        ...(s.pricing ? { pricing: clientPricing(s.pricing) } : {}),
      },
    });
  });
  app.post("/review/:token/decision", async (c) => {
    const ip = clientIp(c);
    if (!allowDecision(`review:${ip}`)) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    const input = await body(c, DecisionInput);
    const done = await decideApproval(db, c.req.param("token"), { ...input, ip, userAgent: c.req.header("user-agent") ?? "" });
    const client = { id: "", name: input.name, email: input.email };
    const approved = input.decision === "approved";
    await audit.item(client, "flowmap", done.optionId, approved ? "flowmap.client_approved" : "flowmap.client_changes_requested", {
      version: done.link.version,
      ip,
      linkId: done.link.id,
      ...(input.comment ? { comment: input.comment } : {}),
      ...(approved ? { from: done.statusBefore, to: "approved" } : {}),
    });
    if (approved && opts.live) {
      const saved = await getOption(db, done.optionId);
      opts.live.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status });
    }
    // Tell whoever sent the link.
    if (done.sender) {
      const maker = done.sender;
      const review = await getApprovalReview(db, c.req.param("token"));
      if (maker && review) {
        const what = `${review.snapshot.flowmap.name} (${review.snapshot.room.name}, ${review.snapshot.project.name})`;
        await notify([
          {
            userId: maker.id,
            reason: approved ? "client_approved" : "client_changes",
            actorName: input.name,
            optionId: done.optionId,
            title: review.snapshot.flowmap.name,
            body: input.comment ? input.comment.slice(0, 280) : approved ? `Version ${done.link.version} is approved and locked.` : "",
          },
        ]);
        await send(
          linkEmail({
            to: maker.email,
            name: maker.name,
            subject: approved ? `${input.name} approved ${review.snapshot.flowmap.name}` : `${input.name} asked for changes to ${review.snapshot.flowmap.name}`,
            intro: approved
              ? `${input.name} (${input.email}) approved version ${done.link.version} of ${what}. The flowmap is now approved and locked.${input.comment ? ` Their note: "${input.comment}"` : ""}`
              : `${input.name} (${input.email}) asked for changes to version ${done.link.version} of ${what}: "${input.comment ?? ""}"`,
            button: "Open the flowmap",
            url: `${appUrl(c)}/options/${encodeURIComponent(done.optionId)}`,
            outro: "You get this email because you sent this client approval link.",
          }),
        );
      }
    }
    return c.json(await getApprovalReview(db, c.req.param("token")));
  });

  // ------------------------------------------------- shared drawing packages
  // A client opens /d/<package id>, signed in by an emailed link or code, reads
  // the drawings as they are now and comments on them (sharedPackages.ts).
  const shared = sharedPackages({
    db,
    body,
    limiter,
    clientIp,
    sessionToken: (c) => tokenOf(c),
    appUrl: (c) => appUrl(c),
    canEmail: !!mailer,
    send: (m) => send(m),
    push: (rows) => pusher.notify(rows),
    contentOf: (projectId, doc) => packageContentOf(projectId, doc),
    planLinks: (doc) => planLinks(doc),
    readLogo: (key) => readLogo(key),
    audit: (user, projectId, action, details) => audit.item(user, "project", projectId, action, details),
  });
  shared.publicRoutes(app);

  // ------------------------------------------------- client proposal links
  // A client opens /p/<token> without an account, reads the proposal as it
  // is now (proposals are never locked) and can accept it. Who accepted, from
  // where and when goes on the link and into the team's audit log.
  const PROPOSAL_LINK_GONE = "This link is invalid or has been withdrawn. Ask the team for a new one.";
  app.get("/p/:token", async (c) => {
    const link = await proposalLinkByToken(db, c.req.param("token"));
    if (!link) return c.json({ error: PROPOSAL_LINK_GONE }, 404);
    return c.json((await proposalForClient(c, link.proposalId)).out);
  });
  const AcceptInput = z.object({
    name: z.string().trim().min(1).max(200),
    initials: z.string().trim().min(1).max(8),
    email: z.union([z.string().trim().email().max(320), z.literal("")]).optional(),
    /** The name as typed into the signature box, drawn in a signature style. */
    signature: z.string().trim().min(1).max(200),
    /** "I accept these terms" was ticked. */
    agree: z.literal(true),
  });
  app.post("/p/:token/accept", async (c) => {
    const ip = clientIp(c);
    if (!allowDecision(`proposal:${ip}`)) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    const input = await body(c, AcceptInput);
    const link = await proposalLinkByToken(db, c.req.param("token"));
    if (!link) return c.json({ error: PROPOSAL_LINK_GONE }, 404);
    // What the client is accepting: the proposal as drawn for them now.
    const seen = await proposalForClient(c, link.proposalId);
    if (seen.out.expired) throw new HTTPException(410, { message: `This proposal expired on ${seen.out.validUntil}. Ask the team for an updated one.` });
    // Online sign-off is a paid feature. On Free the client still reads the proposal by its
    // link and accepts it with the team directly; acceptances already made stay.
    const signer = await teamOfProject(db, seen.p.projectId);
    if (!seen.takesAcceptance || (signer && !(await featureOpen(signer, "signedAcceptance"))))
      throw new HTTPException(403, { message: "This proposal can't be accepted online. Reply to the team that sent it to accept it." });
    let done;
    try {
      done = await acceptProposalLink(db, c.req.param("token"), {
        name: input.name,
        initials: input.initials,
        email: input.email,
        signature: input.signature,
        terms: seen.termsText,
        validUntil: seen.p.doc.validUntil,
        ip,
        userAgent: c.req.header("user-agent") ?? "",
        htmlHash: createHash("sha256").update(seen.out.html).digest("hex"),
        snapshot: seen.snapshot,
        again: seen.out.changedSinceAccepted,
      });
    } catch (e) {
      if (e instanceof ProposalAlreadyAcceptedError) throw new HTTPException(409, { message: e.message });
      if (e instanceof NotFoundError) return c.json({ error: PROPOSAL_LINK_GONE }, 404);
      throw e;
    }
    const p = seen.p;
    await audit.item({ id: "", name: input.name, email: input.email ?? "" }, "project", p.projectId, "project.proposal_accepted", {
      proposalId: p.id,
      proposal: p.name,
      ip,
      linkId: done.id,
      acceptanceId: done.record.id,
      initials: done.record.initials,
      htmlHash: done.record.htmlHash,
      total: done.record.snapshot.total,
    });
    // Tell whoever sent the link (inbox, and their phone as they allow).
    if (done.sentBy)
      await notify([{ userId: done.sentBy, reason: "proposal_accepted", actorName: input.name, projectId: p.projectId, title: p.name, body: `Signed by ${input.name}${input.email ? ` (${input.email})` : ""}.` }]);
    return c.json((await proposalForClient(c, done.proposalId)).out);
  });

  // ------------------------------------------------- client choice page
  const CHOICE_GONE = "This link is invalid or has been withdrawn. Ask the team for a new one.";
  const clientChoice = async (c: Context, link: NonNullable<Awaited<ReturnType<typeof choiceLinkByToken>>>) => {
    const p = await getProposal(db, link.proposalId);
    const [tree, owner, brand, last] = await Promise.all([getProjectTree(db, p.projectId, () => undefined), teamOfProject(db, p.projectId), teamBrandOfProject(db, p.projectId), latestChoiceAnswer(db, link.id)]);
    return {
      name: p.name,
      project: { name: tree.name, client: tree.client },
      company: brand.name,
      madeWith: PLANS[(owner ? (await getTeamBilling(db, owner))?.effective : undefined) ?? "free"].madeWithMark,
      offer: link.offer,
      revision: link.revision,
      sentAt: link.sentAt.toISOString(),
      validUntil: p.doc.validUntil ?? null,
      expired: proposalExpired(p.doc.validUntil),
      /** The newest choice sent. New prices since then mean it no longer stands. */
      last: last && { name: last.name, at: last.createdAt.toISOString(), picks: last.picks, total: last.total, state: last.state, reply: last.reply, current: last.revision === link.revision },
    };
  };
  app.get("/c/:token", async (c) => {
    const link = await choiceLinkByToken(db, c.req.param("token"));
    if (!link) return c.json({ error: CHOICE_GONE }, 404);
    return c.json(await clientChoice(c, link));
  });
  const ChoiceInput = z.object({
    revision: z.number().int(),
    picks: z.record(z.string().max(200), z.string().max(64)),
    name: z.string().trim().min(1).max(200),
    email: z.union([z.string().trim().email().max(320), z.literal("")]).optional(),
    note: z.string().trim().max(2000).optional(),
  });
  app.post("/c/:token", async (c) => {
    const ip = clientIp(c);
    if (!allowDecision(`choice:${ip}`)) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    const input = await body(c, ChoiceInput);
    const link = await choiceLinkByToken(db, c.req.param("token"));
    if (!link) return c.json({ error: CHOICE_GONE }, 404);
    const p = await getProposal(db, link.proposalId);
    if (proposalExpired(p.doc.validUntil)) throw new HTTPException(410, { message: `This proposal expired on ${p.doc.validUntil}. Ask the team for an updated one.` });
    if (input.revision !== link.revision) throw new HTTPException(409, { message: "The prices on this page have been updated. Look through them and send your choice again." });
    const picks = completePicks(link.offer, input.picks);
    if (!picks) throw new HTTPException(400, { message: "One of the options isn't on offer any more. Reload the page and choose again." });
    const { total } = choiceTotals(link.offer, picks);
    const changes = choiceChanges(link.offer, picks);
    const answer = await recordChoice(db, link, { picks, changes, total, name: input.name, email: input.email ?? "", note: input.note ?? "", ip, userAgent: c.req.header("user-agent") ?? "" }).catch((e: unknown) => {
      if (e instanceof ChoiceMovedOnError) throw new HTTPException(409, { message: e.message });
      throw e;
    });
    await audit.item({ id: "", name: input.name, email: input.email ?? "" }, "project", p.projectId, "project.choice_received", { proposalId: p.id, proposal: p.name, ip, total, answerId: answer.id });
    if (link.createdBy)
      await notify([{ userId: link.createdBy, reason: "client_choice", actorName: input.name, projectId: p.projectId, title: p.name, body: `${formatMoney(total)}. Review it before it goes on the flowmap.` }]);
    return c.json(await clientChoice(c, link));
  });

  invoicing.publicRoutes();

  // ------------------------------------------------------------ public API
  // Read-only, for a team's own tools: an API key made on the Team page
  // (Authorization: Bearer rigg_…) sees every project of its team that isn't
  // in the Trash. Documented at rigg.design/developers.
  const allowApi = limiter(300, 60 * 1000);
  const v1 = new Hono<{ Variables: { teamId: string } }>();
  v1.use("*", async (c, next) => {
    const h = c.req.header("Authorization") ?? "";
    const key = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    const found = key ? await teamOfApiKey(db, key) : null;
    if (!found) return c.json({ error: "Send a valid API key: Authorization: Bearer rigg_…" }, 401);
    if (!allowApi(`api:${found.keyId}`)) return c.json({ error: "Too many requests. The limit is 300 a minute per key." }, 429);
    c.set("teamId", found.teamId);
    await next();
  });
  const PageInput = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100), starting_after: z.string().max(100).optional() });
  v1.get("/projects", async (c) => {
    const q = PageInput.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "limit is 1 to 500" }, 400);
    return c.json(await apiListProjects(db, c.var.teamId, { limit: q.data.limit, after: q.data.starting_after }));
  });
  v1.get("/projects/:id", async (c) => c.json(await apiGetProject(db, c.var.teamId, c.req.param("id"))));
  v1.get("/rooms/:id", async (c) => c.json(await apiGetRoom(db, c.var.teamId, c.req.param("id"))));
  v1.get("/flowmaps/:id", async (c) => c.json(await apiGetFlowmap(db, c.var.teamId, c.req.param("id"))));
  v1.get("/flowmaps/:id/bom", async (c) => {
    const flowmap = await apiGetFlowmap(db, c.var.teamId, c.req.param("id"));
    const bom = await flowmapBom(db, flowmap.id, flowmap.design);
    if (c.req.query("format") === "csv") {
      c.header("Content-Type", "text/csv; charset=utf-8");
      c.header("Content-Disposition", `attachment; filename="bom-${flowmap.id}.csv"`);
      return c.body(bomToCsv(bom));
    }
    return c.json({ flowmapId: flowmap.id, version: flowmap.version, status: flowmap.status, ...bom });
  });
  v1.notFound((c) => c.json({ error: "No such endpoint" }, 404));
  app.route("/v1", v1);
  // Sign in with Rigg: how ChatGPT and other agents reach /mcp as a person (oauth.ts).
  const agentSignIn = oauthRoutes({ db, allow: limiter(120, 60 * 1000), clientIp, appUrl, auditTeam: audit.team, limitAccess: (teamId) => limitFeature(teamId, "apiAccess") });
  agentSignIn.publicRoutes(app);
  // The same read API as MCP tools for AI assistants (mcp.ts), on the same keys and rate limit, plus create_flowmap for people who signed in.
  app.route("/mcp", mcpApp(db, { allow: allowApi, appUrl, auditItem: audit.item, keepsCosts: (teamId) => featureOpen(teamId, "costMargin") }));

  // Everything below needs a session.
  app.use("*", async (c, next) => {
    const t = tokenOf(c);
    const session = t ? await getSession(db, t) : null;
    if (!session) return c.json({ error: "Please log in." }, 401);
    c.set("session", session);
    c.set("token", t);
    // Settings > Security lists where each session was last used.
    await touchSession(db, t, { ip: clientIp(c), location: geoOf(c) }).catch((e) => console.error("session", e));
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
  // A flowmap's design is let through for viewers too: they may comment (checked in its route). So are the comments on a drawing package.
  const VIEWER_WRITES = /\/(opened|star|live|exported)$|\/options\/[^/]+\/design$|\/drawing-packages\/[^/]+\/comments(\/[^/]+)?$/;
  const guard = (what: string, projectOf: (id: string) => Promise<string | null>) => async (c: Context<Env>, next: () => Promise<void>) => {
    const projectId = await projectOf(c.req.param("id")!);
    // Having the address is what "anyone with the link" means, so any visit counts as opening the link.
    let access = projectId ? await projectAccess(db, viewer(c), projectId, true) : null;
    if (!access) throw new NotFoundError(`${what} not found`);
    // A member's seat type caps what they may do with this kind of file; "none" hides it.
    const kind = fileKindOf(c.req.method, c.req.path);
    if (kind && access.rights) {
      const r = kind === "flowmap_or_bom" ? betterRight(capRight(access.role, access.rights.flowmap), capRight(access.role, access.rights.bom)) : capRight(access.role, access.rights[kind]);
      if (r === "none") {
        // A project's list of proposals, BOMs or drawings is just empty for a seat that can't see them.
        if (c.req.method === "GET" && /^\/projects\/[^/]+\/(proposals|bom-sheets|drawing-packages)$/.test(c.req.path)) return c.json([]);
        throw new NotFoundError(`${what} not found`);
      }
      c.set("baseRole", access.role);
      access = { ...access, role: r };
    }
    if (c.req.method !== "GET" && !VIEWER_WRITES.test(c.req.path) && access.role !== "edit")
      throw new ForbiddenError("You can view this project but not edit it. Ask someone who can edit to give you edit access.");
    c.set("access", access);
    await next();
  };
  const ownProject = guard("Project", async (id) => id);
  const ownRoom = guard("Room", (id) => projectOfRoom(db, id));
  const ownOption = guard("Option", (id) => projectOfOption(db, id));
  const ownProposal = guard("Proposal", (id) => projectOfProposal(db, id));
  app.use("/projects/:id/*", ownProject);
  app.use("/projects/:id", ownProject);
  app.use("/rooms/:id/*", ownRoom);
  app.use("/rooms/:id", ownRoom);
  app.use("/options/:id/*", ownOption);
  app.use("/options/:id", ownOption);
  app.use("/proposals/:id/*", ownProposal);
  app.use("/proposals/:id", ownProposal);
  const ownDrawings = guard("Drawing package", (id) => projectOfDrawingPackage(db, id));
  app.use("/drawing-packages/:id/*", ownDrawings);
  app.use("/drawing-packages/:id", ownDrawings);
  const ownInvoice = guard("Invoice", (id) => projectOfInvoice(db, id));
  app.use("/invoices/:id/*", ownInvoice);
  app.use("/invoices/:id", ownInvoice);
  const ownBomSheet = guard("BOM", (id) => projectOfBomSheet(db, id));
  app.use("/bom-sheets/:id/*", ownBomSheet);
  app.use("/bom-sheets/:id", ownBomSheet);
  // A viewer seat opens and comments; making projects or changing the team's
  // library and templates needs an editor seat (project writes are capped in sharing.ts).
  const VIEWER_SEAT_BLOCKED = /^\/(projects|sample-project|library\/[^/]+|shared-catalog\/[^/]+\/take|templates\/[^/]+)$/;
  app.use("*", async (c, next) => {
    if (c.var.session.seat === "viewer" && c.req.method !== "GET" && VIEWER_SEAT_BLOCKED.test(c.req.path))
      throw new ForbiddenError("You have a viewer seat in this team. Ask a team admin for an editor seat to make or change designs.");
    await next();
  });
  /** The projects this person can open, in any team. */
  const allowedIds = async (c: Context<Env>, edit = false) =>
    new Set([...(await accessibleProjects(db, viewer(c))).values()].filter((a) => !edit || a.role === "edit").map((a) => a.projectId));
  /** What the client needs to know about its own access, sent with a project, room or flowmap. */
  const accessOf = (c: Context<Env>) => ({ role: c.var.access.role, canShare: c.var.access.canShare, ...(c.var.access.rights ? { rights: c.var.access.rights } : {}) });

  billing.routes((c) => c.var.session.role !== "member");
  invoicing.routes();
  shared.routes(app);
  books.routes(app);
  agentSignIn.routes(app);

  // RiggStudio staff: the admin dashboard of sign-ups and paid accounts.
  const emailList = (v: string | undefined) => (v ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const adminEmails = new Set((opts.adminEmails ?? emailList(process.env.ADMIN_EMAILS)).map((e) => e.toLowerCase()));
  const internalEmails = [...adminEmails, ...(opts.internalEmails ?? emailList(process.env.INTERNAL_EMAILS)).map((e) => e.toLowerCase())];
  const isInternal = (email: string) => {
    const e = email.toLowerCase();
    return internalEmails.some((x) => (x.startsWith("@") ? e.endsWith(x) : e === x));
  };
  const isStaff = (c: Context<Env>) => adminEmails.has(c.var.session.user.email.toLowerCase()) && c.var.session.user.emailVerified !== false;
  const requireStaff = (c: Context<Env>) => {
    // Looks like any other unknown address to everyone else.
    if (!isStaff(c)) throw new NotFoundError("Not found");
  };
  const insightOpts = (c: Context<Env>) => {
    const days = Number(c.req.query("days") ?? 30);
    return {
      days: (INSIGHT_RANGES as readonly number[]).includes(days) ? (days as InsightRange) : 30,
      internal: isInternal,
      includeInternal: c.req.query("internal") === "include",
    };
  };
  app.get("/admin/insights", async (c) => {
    requireStaff(c);
    return c.json(await platformInsights(db, insightOpts(c)));
  });
  app.get("/admin/users.csv", async (c) => {
    requireStaff(c);
    const csv = await usersCsv(db, insightOpts(c));
    return c.body(csv, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="riggstudio-accounts-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  });

  app.get("/auth/me", (c) => c.json({ ...c.var.session, ...(isStaff(c) ? { staff: true } : {}) }));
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
    if (!skipped && answers.roomType && c.var.session.seat !== "viewer") {
      const first = await createFirstDesign(db, team.id, answers.roomType, user.id);
      await audit.item(user, "project", first.projectId, "project.created", { firstDesign: true });
      next = firstDesignPath(first, answers.explore);
    }
    await saveOnboarding(db, user.id, skipped ? {} : answers);
    await sendWelcome(c, user.id);
    return c.json({ session: await getSession(db, c.var.token), next });
  });
  // A guided tour or a tip was shown to them, so it doesn't open by itself again.
  app.post("/me/tours", async (c) => {
    const { tour } = await body(c, z.object({ tour: SeenId }));
    await markTourSeen(db, c.var.session.user.id, tour);
    return c.json({ ok: true });
  });
  // The Send feedback page (the "?" button on every screen). It goes to our own inbox.
  const allowFeedback = limiter(10, 60 * 60 * 1000);
  app.post("/me/feedback", async (c) => {
    const input = await body(c, FeedbackInput);
    const { user, team } = c.var.session;
    if (!mailer) throw new HTTPException(503, { message: "Feedback can't be sent from here yet. Write to hey@rigg.design instead." });
    if (!allowFeedback(user.id)) throw new HTTPException(429, { message: "That's a lot of feedback, thank you. Try again in an hour." });
    try {
      await mailer(feedbackEmail({ ...input, user, team: team.name, appUrl: appUrl(c) }));
    } catch (e) {
      console.error("feedback email failed", e);
      throw new HTTPException(502, { message: "Couldn't send your feedback. Try again." });
    }
    return c.json({ ok: true });
  });
  // ------------------------------------------------- Settings > Account
  app.patch("/me", async (c) => {
    const { name } = await body(c, z.object({ name: z.string().trim().min(1, "Enter your name").max(100) }));
    await updateProfile(db, c.var.session.user.id, { name });
    return c.json(await getSession(db, c.var.token));
  });
  // A new email address: the password (when the account has one) proves it's them.
  // The new address gets a confirmation link; the old one is told it changed.
  app.put("/me/email", async (c) => {
    const { email, password } = await body(c, z.object({ email: z.string().trim().email("Enter a valid email"), password: z.string().max(200).optional() }));
    if (!allowAttempt(`email|${c.var.session.user.id}`)) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    let changed;
    try {
      changed = await changeEmail(db, c.var.session.user.id, email, password);
    } catch (e) {
      // Not a 401: that would sign them out.
      if (e instanceof AuthError) throw new HTTPException(400, { message: e.message });
      throw e;
    }
    if (changed.previous !== changed.user.email) {
      await sendVerification(c, changed.user);
      await send({
        to: changed.previous,
        toName: changed.user.name,
        subject: "Your RiggStudio email was changed",
        text: `Hi${changed.user.name ? ` ${changed.user.name}` : ""},\n\nThe email for your RiggStudio account was changed to ${changed.user.email}. If you didn't do this, reply to this email straight away.\n\nRiggStudio`,
        html: `<p>Hi${changed.user.name ? ` ${escapeHtml(changed.user.name)}` : ""},</p><p>The email for your RiggStudio account was changed to <b>${escapeHtml(changed.user.email)}</b>. If you didn't do this, reply to this email straight away.</p><p>RiggStudio</p>`,
      });
    }
    return c.json(await getSession(db, c.var.token));
  });
  // Profile picture: a signed upload form, then the key is saved here (null removes it).
  app.post("/me/avatar/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `avatars/${c.var.session.user.id}/${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_AVATAR_BYTES, ...(await media.uploadForm(key, contentType, MAX_AVATAR_BYTES)) });
  });
  app.put("/me/avatar", async (c) => {
    const { key } = await body(c, z.object({ key: z.string().max(300).nullable() }));
    const userId = c.var.session.user.id;
    if (key !== null) {
      if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
      if (!key.startsWith(`avatars/${userId}/`) || key.includes("..")) throw new HTTPException(400, { message: "That picture isn't yours." });
      if (!(await media.exists(key))) throw new HTTPException(400, { message: "The upload didn't finish. Try again." });
    }
    const { previous } = await setAvatar(db, userId, key);
    if (previous && previous !== key && !isDefaultAvatarKey(previous) && media) await media.remove(previous).catch((e) => console.error("media", e));
    return c.json(await getSession(db, c.var.token));
  });
  // Anyone's picture, for people who share a team with them: a short-lived link.
  app.get("/users/:id/avatar", async (c) => {
    const key = await avatarKeyFor(db, c.var.session.user.id, c.req.param("id"));
    // The apps show built-in pictures themselves; this is for open tabs from before they could.
    const preset = defaultAvatarOf(key);
    if (preset) return c.redirect(`${appUrl(c)}${defaultAvatarPath(preset)}`, 302);
    if (!key || !media) throw new NotFoundError("No picture");
    c.header("Cache-Control", "private, max-age=3000");
    return c.redirect(await media.readUrl(key), 302);
  });

  // ------------------------------------------------ Settings > Security
  app.get("/me/sessions", async (c) => c.json(await listSessions(db, c.var.session.user.id, c.var.token)));
  app.delete("/me/sessions/:id", async (c) => c.json({ ended: await endSessions(db, c.var.session.user.id, c.var.token, c.req.param("id")) }));
  app.put("/me/password", async (c) => {
    const { current, password } = await body(c, z.object({ current: z.string().max(PASSWORD_MAX).optional(), password: z.string().max(PASSWORD_MAX) }));
    const { user } = c.var.session;
    if (!allowAttempt(`password|${user.id}`)) throw new HTTPException(429, { message: "Too many attempts. Try again in a few minutes." });
    const check = checkPassword(password, { email: user.email, name: user.name });
    if (!check.ok) throw new HTTPException(400, { message: check.problems[0] });
    if (breached && (await breached(password))) throw new HTTPException(400, { message: "This password has appeared in a known data breach. Choose a different one." });
    try {
      await changePassword(db, user.id, c.var.token, current, password);
    } catch (e) {
      if (e instanceof AuthError) throw new HTTPException(400, { message: e.message });
      throw e;
    }
    return c.json(await getSession(db, c.var.token));
  });

  // ------------------------------------------- Settings > Notifications
  app.get("/me/notification-prefs", async (c) => c.json(await getNotificationPrefs(db, c.var.session.user.id)));
  app.put("/me/notification-prefs", async (c) => {
    const patch = await body(c, NotificationPrefs.partial());
    return c.json(await setNotificationPrefs(db, c.var.session.user.id, patch));
  });
  // Rigg Survey registers the phone's push token once notifications are allowed, and removes it when turned off or signing out.
  const PushDeviceInput = z.object({ token: z.string().min(16).max(4096), platform: z.enum(["ios", "android"]), sandbox: z.boolean().optional() });
  app.post("/me/push-devices", async (c) => {
    const input = await body(c, PushDeviceInput);
    await savePushDevice(db, { ...input, userId: c.var.session.user.id, sessionToken: c.var.token });
    return c.json({ ok: true });
  });
  app.post("/me/push-devices/remove", async (c) => {
    const { token } = await body(c, PushDeviceInput.pick({ token: true }));
    await removePushDevice(db, c.var.session.user.id, token);
    return c.json({ ok: true });
  });
  // The web app polls this for desktop notifications.
  app.get("/me/notifications", async (c) => {
    const after = c.req.query("after");
    const since = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : undefined;
    return c.json(await listNotifications(db, c.var.session.user.id, since, c.req.query("unread") === "1"));
  });
  app.get("/me/notifications/counts", async (c) => c.json(await notificationCounts(db, c.var.session.user.id)));
  app.post("/me/notifications/read", async (c) => {
    const { ids } = await body(c, z.object({ ids: z.array(z.string().max(40)).max(200).optional() }));
    await markNotificationsRead(db, c.var.session.user.id, ids);
    return c.json({ ok: true });
  });

  // ------------------------------------------------ Settings > Fonts
  // The team's own fonts. Anyone in the team can use them; owners and admins
  // add them, and must confirm the team is licensed to use each one.
  const fontView = ({ fileKey: _k, ...f }: Awaited<ReturnType<typeof listFonts>>[number]) => f;
  app.get("/team/fonts", async (c) => c.json((await listFonts(db, c.var.session.team.id)).map(fontView)));
  app.post("/team/fonts/upload", async (c) => {
    requireAdmin(c);
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    const { format } = await body(c, z.object({ format: z.enum(FONT_FORMATS) }));
    const id = newFontId();
    const key = `fonts/${c.var.session.team.id}/${id}.${format}`;
    return c.json({ id, key, maxBytes: MAX_FONT_BYTES, ...(await media.uploadForm(key, FONT_TYPES[format], MAX_FONT_BYTES)) });
  });
  app.post("/team/fonts", async (c) => {
    requireAdmin(c);
    const input = await body(
      c,
      z.object({
        id: z.string().regex(/^fnt_[a-z0-9]{16}$/),
        key: z.string().max(300),
        family: z.string().trim().min(1, "Name the font family").max(80),
        weight: z.number().int().min(100).max(900),
        style: z.enum(["normal", "italic"]),
        format: z.enum(FONT_FORMATS),
        fileName: z.string().max(200).default(""),
        licenceNote: z.string().trim().max(500).default(""),
        licensed: z.literal(true, { message: "Confirm your team holds a license for this font." }),
      }),
    );
    const teamId = c.var.session.team.id;
    if (input.key !== `fonts/${teamId}/${input.id}.${input.format}`) throw new HTTPException(400, { message: "That file isn't this team's." });
    if (!media || !(await media.exists(input.key))) throw new HTTPException(400, { message: "The upload didn't finish. Try again." });
    const font = await addFont(db, teamId, c.var.session.user.id, { id: input.id, family: input.family, weight: input.weight, style: input.style, format: input.format, fileKey: input.key, fileName: input.fileName, licenceNote: input.licenceNote });
    await audit.team(teamId, c.var.session.user, "team.font_added", { kind: "font", id: font.id, name: font.family }, { weight: font.weight, style: font.style, licence: font.licenceNote });
    return c.json(fontView(font), 201);
  });
  app.delete("/team/fonts/:id", async (c) => {
    requireAdmin(c);
    const teamId = c.var.session.team.id;
    const font = (await listFonts(db, teamId)).find((f) => f.id === c.req.param("id"));
    const key = await removeFont(db, teamId, c.req.param("id"));
    if (key && media) await media.remove(key).catch((e) => console.error("media", e));
    if (font) await audit.team(teamId, c.var.session.user, "team.font_removed", { kind: "font", id: font.id, name: font.family }, { weight: font.weight, style: font.style });
    return c.json({ ok: true });
  });
  // The font file itself, same-origin (browsers fetch fonts with CORS).
  app.get("/team/fonts/:id/file", async (c) => {
    const key = await fontFileKey(db, c.var.session.team.id, c.req.param("id"));
    if (!key || !media) throw new NotFoundError("No such font");
    const res = await fetch(await media.readUrl(key));
    if (!res.ok) throw new NotFoundError("No such font");
    const format = key.split(".").pop() as FontFormat;
    return c.body(await res.arrayBuffer(), 200, { "Content-Type": FONT_TYPES[format] ?? "application/octet-stream", "Cache-Control": "private, max-age=86400" });
  });

  app.post("/auth/team", async (c) => {
    const { teamId } = await body(c, SwitchTeamInput);
    await switchTeam(db, c.var.token, c.var.session.user.id, teamId);
    return c.json(await getSession(db, c.var.token));
  });
  app.post("/auth/invites/:code/accept", async (c) => {
    const code = c.req.param("code");
    const joining = await inviteTeamId(db, code);
    if (joining && !c.var.session.teams.some((t) => t.id === joining)) await limitJoin(code);
    const teamId = await acceptInvite(db, c.var.token, c.var.session.user.id, code);
    const u = c.var.session.user;
    await audit.team(teamId, u, "team.member_joined", { kind: "member", id: u.id, name: u.name || u.email });
    await billing.syncSeats(teamId);
    return c.json(await getSession(db, c.var.token));
  });

  // ------------------------------------------------------------------ team
  app.get("/team", async (c) => {
    const teamId = c.var.session.team.id;
    const members = await listMembers(db, teamId);
    return c.json({
      team: c.var.session.team,
      role: c.var.session.role,
      // When someone was last active is for the team's owners and admins.
      members: isAdmin(c) ? members : members.map(({ lastActiveAt: _, ...m }) => m),
      invites: isAdmin(c) ? await listInvites(db, teamId) : [],
      settings: await getTeamSettings(db, teamId),
      logoUrl: await logoUrlOf(teamId),
    });
  });
  const logoUrlOf = async (teamId: string) => {
    return readLogo(await teamLogoKey(db, teamId));
  };
  // The team's logo, shown on its proposals: the browser asks for a signed upload
  // form, sends the file straight to storage, then saves the key here (null removes it).
  app.post("/team/logo/upload", async (c) => {
    requireAdmin(c);
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `teams/${c.var.session.team.id}/logo-${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_IMAGE_BYTES, ...(await media.uploadForm(key, contentType, MAX_IMAGE_BYTES)) });
  });
  // An SVG logo comes through the API, not straight to storage: it's cleaned
  // first (svgSanitize.ts), and only the cleaned drawing is kept.
  app.post("/team/logo/svg", async (c) => {
    requireAdmin(c);
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    const teamId = c.var.session.team.id;
    const { svg } = await body(c, z.object({ svg: z.string().min(1).max(1_000_000, "SVG logos can be up to 1 MB.") }));
    const clean = sanitizeSvg(svg);
    if (!clean) throw new HTTPException(400, { message: "That SVG couldn't be read, or has nothing to draw. Export it again as a plain SVG, or use a PNG." });
    const key = `teams/${teamId}/logo-${randomUUID()}.svg`;
    await media.put(key, new TextEncoder().encode(clean), "image/svg+xml");
    const previous = await setTeamLogo(db, teamId, key);
    if (previous && previous !== key) await media.remove(previous).catch((e) => console.error("media", e));
    await audit.team(teamId, c.var.session.user, "team.logo_changed", { kind: "team", id: teamId, name: c.var.session.team.name }, { removed: false, svg: true });
    return c.json({ logoUrl: await logoUrlOf(teamId) });
  });
  app.put("/team/logo", async (c) => {
    requireAdmin(c);
    const teamId = c.var.session.team.id;
    const { key } = await body(c, z.object({ key: z.string().max(300).nullable() }));
    if (key !== null) {
      if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
      if (!key.startsWith(`teams/${teamId}/logo-`) || key.includes("..")) throw new HTTPException(400, { message: "That image doesn't belong to this team." });
      if (!(await media.exists(key))) throw new HTTPException(400, { message: "The upload didn't finish. Try again." });
    }
    const previous = await setTeamLogo(db, teamId, key);
    if (previous && previous !== key && !isDefaultAvatarKey(previous) && media) await media.remove(previous).catch((e) => console.error("media", e));
    await audit.team(teamId, c.var.session.user, "team.logo_changed", { kind: "team", id: teamId, name: c.var.session.team.name }, { removed: key === null });
    return c.json({ logoUrl: await logoUrlOf(teamId) });
  });
  app.patch("/team/settings", async (c) => {
    requireAdmin(c);
    const input = await body(c, TeamSettingsInput);
    const teamId = c.var.session.team.id;
    // Markup, margin targets and what labour costs are cost-and-margin settings (paid plans).
    // Clearing them, or saving them unchanged, is always fine.
    if (!(await featureOpen(teamId, "costMargin"))) {
      const held = await getTeamSettings(db, teamId);
      const oldCost = new Map((held.labourRates ?? []).map((r) => [r.id, r.cost]));
      const changed =
        (input.markupPercent != null && input.markupPercent !== held.markupPercent) ||
        (input.minMarginPercent != null && input.minMarginPercent !== held.minMarginPercent) ||
        (input.labourRates ?? []).some((r) => r.cost !== undefined && r.cost !== oldCost.get(r.id));
      if (changed) await limitFeature(teamId, "costMargin");
    }
    const before = await getTeamSettings(db, teamId);
    // Limiting who can join and ending link sharing are Team plan controls. Loosening them, or saving them unchanged, is always fine.
    const newDomain = (input.allowedDomains ?? []).some((d) => !before.allowedDomains?.includes(d));
    if (newDomain || (input.linkSharing === false && before.linkSharing !== false)) await limitFeature(teamId, "securityControls");
    // Defaults are stored as "missing": every domain allowed, link sharing on.
    const patch = { ...input, ...(input.allowedDomains?.length === 0 ? { allowedDomains: null } : {}), ...(input.linkSharing === true ? { linkSharing: null } : {}) };
    const after = await updateTeamSettings(db, teamId, patch);
    // Turning links off ends them on every project now, not just new ones.
    const linksEnded = after.linkSharing === false && before.linkSharing !== false ? await endLinkSharing(db, teamId) : 0;
    const domains = (s: typeof before) => (s.allowedDomains ?? []).join(", ");
    if (domains(before) !== domains(after) || (before.linkSharing !== false) !== (after.linkSharing !== false))
      await audit.team(teamId, c.var.session.user, "team.security_changed", { kind: "team", id: teamId, name: c.var.session.team.name }, {
        allowedDomains: { from: before.allowedDomains ?? [], to: after.allowedDomains ?? [] },
        linkSharing: { from: before.linkSharing !== false, to: after.linkSharing !== false },
        linksEnded: linksEnded || undefined,
      });
    return c.json(after);
  });
  // The team admin's Overview: every project's stage and value, client approvals.
  app.get("/team/overview", async (c) => {
    requireAdmin(c);
    return c.json(await teamOverview(db, c.var.session.team.id, productLookup(await listProducts(db))));
  });
  app.patch("/team", async (c) => {
    requireAdmin(c);
    const { name } = await body(c, TeamInput);
    const before = c.var.session.team.name;
    const renamed = await renameTeam(db, c.var.session.team.id, name);
    await audit.team(renamed.id, c.var.session.user, "team.renamed", { kind: "team", id: renamed.id, name }, { from: before });
    return c.json(renamed);
  });
  app.post("/team/invites", async (c) => {
    requireAdmin(c);
    const input = await body(c, InviteInput);
    if (input.role === "owner" && c.var.session.role !== "owner") throw new ForbiddenError("Only owners can invite owners.");
    const seat = input.role === "member" ? (input.rights ? (isPaidRights(input.rights) ? "editor" : "viewer") : input.seat) : "editor";
    if (input.email) {
      const { allowedDomains } = await getTeamSettings(db, c.var.session.team.id);
      if (!domainAllowed(allowedDomains, input.email))
        throw new HTTPException(400, { message: `Only ${allowedDomains!.map((d) => `@${d}`).join(" or ")} addresses can join this team. Change it in Team > Security.` });
    }
    if (input.role === "member" && input.rights && !isPlainSeat(input.rights)) await limitFeature(c.var.session.team.id, "seatRights");
    if (seat === "editor") await limit(c.var.session.team.id, "editors");
    const made = await createInvite(db, c.var.session.team.id, c.var.session.user.id, { role: input.role, seat, rights: input.role === "member" ? input.rights : undefined, email: input.email || undefined });
    await audit.team(c.var.session.team.id, c.var.session.user, "team.invite_created", { kind: "invite", id: made.invite.id, name: made.invite.email }, {
      role: made.invite.role,
      seat: made.invite.seat,
      seatType: made.invite.role === "member" && input.rights ? seatTypeOf(input.rights) : undefined,
    });
    return c.json(made, 201);
  });
  app.delete("/team/invites/:id", async (c) => {
    requireAdmin(c);
    const inv = (await listInvites(db, c.var.session.team.id)).find((i) => i.id === c.req.param("id"));
    await revokeInvite(db, c.var.session.team.id, c.req.param("id"));
    if (inv) await audit.team(c.var.session.team.id, c.var.session.user, "team.invite_revoked", { kind: "invite", id: inv.id, name: inv.email }, { role: inv.role });
    return c.json({ ok: true });
  });
  app.patch("/team/members/:userId", async (c) => {
    if (c.var.session.role !== "owner") throw new ForbiddenError("Only team owners can change roles.");
    const { role } = await body(c, RoleInput);
    const teamId = c.var.session.team.id;
    const target = (await listMembers(db, teamId)).find((m) => m.id === c.req.param("userId"));
    // Owners and admins always have an editor seat, so promoting a viewer takes one.
    const gainsSeat = !!target && role !== "member" && target.role === "member" && target.seat === "viewer";
    if (gainsSeat) await limit(teamId, "editors");
    const row = await setMemberRole(db, teamId, c.req.param("userId"), role);
    if (target && target.role !== role)
      await audit.team(teamId, c.var.session.user, "team.role_changed", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email, from: target.role, to: role });
    if (gainsSeat) {
      await audit.team(teamId, c.var.session.user, "team.seat_changed", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email, from: "viewer", to: "editor" });
      await billing.syncSeats(teamId);
    }
    return c.json(row);
  });
  // Seats, like Figma's: owners and admins move members between an editor seat
  // (billed, counts against the plan's limit) and a free viewer seat.
  app.put("/team/members/:userId/seat", async (c) => {
    requireAdmin(c);
    const { seat } = await body(c, SeatInput);
    const teamId = c.var.session.team.id;
    const target = (await listMembers(db, teamId)).find((m) => m.id === c.req.param("userId"));
    if (!target) throw new NotFoundError("Member not found");
    const before = target.role !== "member" ? "editor" : target.seat;
    if (seat === "editor" && before !== "editor") await limit(teamId, "editors");
    const row = await setMemberSeat(db, teamId, target.id, seat);
    if (before !== seat) {
      await audit.team(teamId, c.var.session.user, "team.seat_changed", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email, from: before, to: seat });
      await billing.syncSeats(teamId);
    } else if (target.seatRequestedAt) {
      await audit.team(teamId, c.var.session.user, "team.seat_request_declined", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email });
    }
    return c.json(row);
  });
  // Seat types: what a member may do with each kind of file. Any right to edit takes an editor seat.
  app.put("/team/members/:userId/rights", async (c) => {
    requireAdmin(c);
    const { rights } = await body(c, z.object({ rights: RightsInput }));
    const teamId = c.var.session.team.id;
    const target = (await listMembers(db, teamId)).find((m) => m.id === c.req.param("userId"));
    if (!target) throw new NotFoundError("Member not found");
    const seatBefore = target.role !== "member" ? "editor" : target.seat;
    const seatAfter = isPaidRights(rights) ? "editor" : "viewer";
    if (!isPlainSeat(rights) && FILE_KINDS.some((k) => rights[k.kind] !== target.rights[k.kind])) await limitFeature(teamId, "seatRights");
    if (seatAfter === "editor" && seatBefore !== "editor") await limit(teamId, "editors");
    await setMemberRights(db, teamId, target.id, rights);
    const from = seatTypeOf(target.rights);
    const to = seatTypeOf(rights);
    if (from !== to || from === "custom")
      await audit.team(teamId, c.var.session.user, "team.seat_changed", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email, from: seatBefore, to: seatAfter, seatType: { from, to }, rights });
    if (seatBefore !== seatAfter) await billing.syncSeats(teamId);
    return c.json({ ok: true });
  });
  // A member on a viewer seat asks the admins for an editor seat (asked: false withdraws it).
  app.post("/team/seat-request", async (c) => {
    const { asked } = await body(c, SeatRequestInput);
    const { team, user } = c.var.session;
    const mine = await memberSeat(db, team.id, user.id);
    if (!mine || mine.seat !== "viewer") throw new HTTPException(400, { message: "You already have an editor seat." });
    await setSeatRequest(db, team.id, user.id, asked);
    if (asked && !mine.seatRequestedAt) {
      await audit.team(team.id, user, "team.seat_requested", { kind: "member", id: user.id, name: user.name || user.email });
      // Owners and admins answer seat requests: tell them (inbox, and email as they allow).
      const admins = (await listMembers(db, team.id)).filter((m) => m.role !== "member");
      await notify(admins.map((a) => ({ userId: a.id, reason: "seat_request" as const, actorId: user.id, actorName: user.name || user.email, title: team.name, body: "" })));
      const prefs = await prefsOf(db, admins.map((a) => a.id));
      for (const a of admins)
        if (wantsEmail(prefs.get(a.id)!, "seat_request"))
          await send(
            linkEmail({
              to: a.email,
              name: a.name,
              subject: `${user.name || user.email} asked for an editor seat in ${team.name}`,
              intro: `${user.name || user.email} has a viewer seat in ${team.name} and asked for an editor seat, so they can make and change designs.`,
              button: "Review the request",
              url: `${appUrl(c)}/team`,
              outro: "Change which emails you get in Settings > Notifications.",
            }),
          );
    }
    return c.json(await getSession(db, c.var.token));
  });
  // An admin turns a seat request down: the person stays a viewer and may ask again.
  app.delete("/team/members/:userId/seat-request", async (c) => {
    requireAdmin(c);
    const teamId = c.var.session.team.id;
    const target = (await listMembers(db, teamId)).find((m) => m.id === c.req.param("userId"));
    if (!target?.seatRequestedAt) return c.json({ ok: true });
    await setSeatRequest(db, teamId, target.id, false);
    await audit.team(teamId, c.var.session.user, "team.seat_request_declined", { kind: "member", id: target.id, name: target.name || target.email }, { email: target.email });
    return c.json({ ok: true });
  });
  app.delete("/team/members/:userId", async (c) => {
    const target = c.req.param("userId");
    const teamId = c.var.session.team.id;
    const leaving = target === c.var.session.user.id;
    const members = await listMembers(db, teamId);
    const person = members.find((m) => m.id === target);
    // Anyone can leave; owners and admins can remove others (only owners can remove an owner).
    if (!leaving) {
      requireAdmin(c);
      if (person?.role === "owner" && c.var.session.role !== "owner") throw new ForbiddenError("Only owners can remove an owner.");
    }
    if (!person) return c.json({ ok: true, projectsMoved: 0 });
    // Their projects go to whoever the admin chose, else to the admin removing
    // them, else (leaving) to the team's longest-standing owner who stays.
    const heir = c.req.query("transferTo") || (leaving ? await defaultHeir(db, teamId, target) : c.var.session.user.id);
    if (heir && !members.some((m) => m.id === heir)) throw new ForbiddenError("Their projects can only go to someone in the team.");
    await removeMember(db, teamId, target); // checks the team keeps an owner, before anything changes hands
    const moved = await handOverProjects(db, teamId, target, heir || null);
    await billing.syncSeats(teamId);
    const to = members.find((m) => m.id === heir);
    await audit.team(
      teamId,
      c.var.session.user,
      leaving ? "team.member_left" : "team.member_removed",
      { kind: "member", id: person.id, name: person.name || person.email },
      { email: person.email, role: person.role, projectsMovedTo: moved && to ? to.name || to.email : undefined, projectsMoved: moved },
    );
    return c.json({ ok: true, projectsMoved: moved });
  });

  // Team admin: every project in the team, who owns it, and the audit log.
  app.get("/team/projects", async (c) => {
    requireAdmin(c);
    return c.json(await listTeamProjects(db, c.var.session.team.id));
  });
  const AuditQueryInput = z.object({
    before: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(1000).optional(),
    category: z.enum(["created", "shared", "approved", "deleted", "exported", "team", "other"]).optional(),
    actorId: z.string().max(100).optional(),
    projectId: z.string().max(100).optional(),
    format: z.enum(["json", "csv"]).optional(),
  });
  app.get("/team/audit", async (c) => {
    requireAdmin(c);
    const parsed = AuditQueryInput.safeParse(c.req.query());
    if (!parsed.success) throw new HTTPException(400, { message: "Invalid filter" });
    const { format, ...q } = parsed.data;
    const teamId = c.var.session.team.id;
    await limitFeature(teamId, "auditLog");
    if (format === "csv") {
      // The whole log (or what the filters leave), oldest last, up to 50,000 lines.
      const all = [];
      let before = q.before;
      for (let i = 0; i < 50; i++) {
        const page = await listAudit(db, teamId, { ...q, category: q.category as AuditCategory | undefined, before, limit: 1000 });
        all.push(...page.events);
        if (!page.next) break;
        before = page.next;
      }
      c.header("Content-Type", "text/csv; charset=utf-8");
      c.header("Content-Disposition", `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
      return c.body(auditToCsv(all));
    }
    return c.json(await listAudit(db, teamId, { ...q, category: q.category as AuditCategory | undefined }));
  });

  // Integrations: API keys and webhooks, managed by the team's owners and admins.
  const allowPrivateWebhooks = opts.allowPrivateWebhooks ?? process.env.WEBHOOK_ALLOW_PRIVATE === "1";
  const checkUrl = (url: string) => {
    const problem = webhookUrlProblem(url, allowPrivateWebhooks);
    if (problem) throw new HTTPException(400, { message: problem });
  };
  app.get("/team/api-keys", async (c) => {
    requireAdmin(c);
    return c.json(await listApiKeys(db, c.var.session.team.id));
  });
  app.post("/team/api-keys", async (c) => {
    requireAdmin(c);
    const { name } = await body(c, ApiKeyInput);
    const { user, team } = c.var.session;
    // Keys and webhooks a team already has keep working on any plan.
    await limitFeature(team.id, "apiAccess");
    const made = await createApiKey(db, team.id, name, { id: user.id, name: user.name || user.email });
    await audit.team(team.id, user, "team.api_key_created", { kind: "api_key", id: made.apiKey.id, name }, { prefix: made.apiKey.prefix });
    return c.json(made, 201);
  });
  app.delete("/team/api-keys/:id", async (c) => {
    requireAdmin(c);
    const { user, team } = c.var.session;
    const key = await revokeApiKey(db, team.id, c.req.param("id"));
    if (!key) throw new NotFoundError("No working key with that id.");
    await audit.team(team.id, user, "team.api_key_revoked", { kind: "api_key", id: key.id, name: key.name }, { prefix: key.prefix });
    return c.json(key);
  });
  app.get("/team/webhooks", async (c) => {
    requireAdmin(c);
    return c.json({ webhooks: await listWebhooks(db, c.var.session.team.id), events: WEBHOOK_EVENTS });
  });
  app.post("/team/webhooks", async (c) => {
    requireAdmin(c);
    const input = await body(c, WebhookInput);
    checkUrl(input.url);
    const { user, team } = c.var.session;
    await limitFeature(team.id, "apiAccess");
    const made = await createWebhook(db, team.id, input, user.id);
    await audit.team(team.id, user, "team.webhook_created", { kind: "webhook", id: made.webhook.id, name: made.webhook.url }, { events: made.webhook.events });
    return c.json(made, 201);
  });
  app.patch("/team/webhooks/:id", async (c) => {
    requireAdmin(c);
    const input = await body(c, WebhookUpdateInput);
    if (input.url !== undefined) checkUrl(input.url);
    const { user, team } = c.var.session;
    const { before, after } = await updateWebhook(db, team.id, c.req.param("id"), input);
    const changed: Record<string, unknown> = {};
    if (input.url !== undefined && input.url !== before.url) changed.url = { from: before.url, to: after.url };
    if (input.events && !sameJson(input.events, before.events)) changed.events = { from: before.events, to: after.events };
    if (input.active !== undefined && input.active !== before.active) changed.active = after.active;
    if (Object.keys(changed).length)
      await audit.team(team.id, user, "team.webhook_updated", { kind: "webhook", id: after.id, name: after.url }, changed);
    return c.json(after);
  });
  app.delete("/team/webhooks/:id", async (c) => {
    requireAdmin(c);
    const { user, team } = c.var.session;
    const gone = await deleteWebhook(db, team.id, c.req.param("id"));
    await audit.team(team.id, user, "team.webhook_deleted", { kind: "webhook", id: gone.id, name: gone.url });
    return c.json({ ok: true });
  });
  app.post("/team/webhooks/:id/secret", async (c) => {
    requireAdmin(c);
    const { user, team } = c.var.session;
    const secret = await rotateWebhookSecret(db, team.id, c.req.param("id"));
    const hook = (await listWebhooks(db, team.id)).find((w) => w.id === c.req.param("id"))!;
    await audit.team(team.id, user, "team.webhook_updated", { kind: "webhook", id: hook.id, name: hook.url }, { secretRotated: true });
    return c.json({ secret });
  });
  app.get("/team/webhooks/:id/deliveries", async (c) => {
    requireAdmin(c);
    return c.json(await listDeliveries(db, c.var.session.team.id, c.req.param("id")));
  });
  // A "ping" event to this endpoint only, to check it is set up right.
  app.post("/team/webhooks/:id/test", async (c) => {
    requireAdmin(c);
    const { user, team } = c.var.session;
    const hook = (await listWebhooks(db, team.id)).find((w) => w.id === c.req.param("id"));
    if (!hook) throw new NotFoundError("Webhook not found");
    if (!hook.active) throw new HTTPException(400, { message: "Switch the webhook on to send it a test event." });
    await enqueueWebhookEvent(db, team.id, "ping", { message: "Test event from Rigg", actor: { name: user.name, email: user.email } }, { only: hook.id });
    await opts.webhooks?.kick();
    return c.json((await listDeliveries(db, team.id, hook.id, 1))[0] ?? null);
  });
  app.post("/team/webhooks/:id/deliveries/:deliveryId/retry", async (c) => {
    requireAdmin(c);
    await redeliver(db, c.var.session.team.id, c.req.param("id"), c.req.param("deliveryId"));
    await opts.webhooks?.kick();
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
  // The library's grid: cells typed or pasted, saved together as the person goes.
  app.post("/library/save", async (c) => {
    const input = await body(c, LibrarySaveInput);
    if (new Set(input.items.map((i) => i.id)).size !== input.items.length) throw new HTTPException(400, { message: "The same item is in there twice" });
    if (input.items.some((i) => input.remove.includes(i.id))) throw new HTTPException(400, { message: "An item can't be saved and removed at once" });
    return c.json(await saveLibraryItems(db, c.var.session.team.id, input, c.var.session.user.id));
  });
  // A supplier price list, read and matched in the browser (core priceList.ts):
  // the new and changed items, saved together, with one line in the audit log.
  app.post("/library/import", async (c) => {
    const input = await body(c, LibraryImportInput);
    const teamId = c.var.session.team.id;
    // Supplier price lists are a paid feature; the library itself, and what's already in it, stay open on Free.
    await limitFeature(teamId, "priceListImport");
    const result = await importLibraryItems(db, teamId, input.items, c.var.session.user.id);
    await audit.team(teamId, c.var.session.user, "team.price_list_imported", { kind: "team", name: input.source }, {
      added: result.added,
      updated: result.updated,
      ...(input.fileName ? { fileName: input.fileName } : {}),
    });
    return c.json(result);
  });
  // Duplicates in the library merged into one item (core mergeLibraryItems), logged.
  app.post("/library/merge", async (c) => {
    const input = await body(c, z.object({ keepId: z.string().min(1).max(100), ids: z.array(z.string().min(1).max(100)).min(1).max(50) }));
    if (!input.ids.some((id) => id !== input.keepId)) throw new HTTPException(400, { message: "Pick at least two items to merge" });
    const teamId = c.var.session.team.id;
    const merged = await mergeLibrary(db, teamId, input.keepId, input.ids);
    const name = [merged.brand, merged.model].filter(Boolean).join(" ") || merged.name;
    await audit.team(teamId, c.var.session.user, "team.library_merged", { kind: "team", name }, { merged: input.ids.filter((id) => id !== input.keepId).length });
    return c.json(merged);
  });
  app.delete("/library/:id", async (c) => {
    await deleteLibraryItem(db, c.var.session.team.id, c.req.param("id"));
    return c.json({ ok: true });
  });

  // The Rigg catalog: product facts, no prices. The products that come with Rigg are always
  // there (core baseCatalog.ts); the ones from teams that chose to share need sharing switched on.
  const sharedCatalog = opts.sharedCatalog ?? process.env.SHARED_CATALOG === "on";
  const requireCatalog = () => {
    if (!sharedCatalog) throw new NotFoundError("Not found");
  };
  app.get("/shared-catalog/status", (c) => c.json({ available: true, sharing: sharedCatalog }));
  app.get("/shared-catalog", async (c) => {
    const query = z
      .object({ q: z.string().max(200).optional(), category: ProductCategory.optional(), offset: z.coerce.number().int().min(0).max(1_000_000).optional(), limit: z.coerce.number().int().min(1).max(CATALOG_PAGE).optional() })
      .safeParse({ q: c.req.query("q"), category: c.req.query("category") || undefined, offset: c.req.query("offset"), limit: c.req.query("limit") });
    if (!query.success) throw new HTTPException(400, { message: "That search can't be read" });
    return c.json(await searchCatalog(db, { ...query.data, shared: sharedCatalog }));
  });
  // Into the team's library: a new item without a price, or the blanks of the one they have.
  app.post("/shared-catalog/:id/take", async (c) => {
    return c.json(await takeFromCatalog(db, c.var.session.team.id, c.req.param("id"), c.var.session.user.id, { shared: sharedCatalog }));
  });
  // Whether the team shares its own facts: owners and admins only, off until they turn it on.
  // Turning it off works even where the catalog itself is switched off.
  app.get("/team/catalog-sharing", async (c) => {
    requireAdmin(c);
    return c.json({ available: sharedCatalog, ...(await catalogSharingInfo(db, c.var.session.team.id)) });
  });
  app.put("/team/catalog-sharing", async (c) => {
    requireAdmin(c);
    // `terms` is the wording the admin had on screen: agreeing to an older one doesn't count.
    const input = await body(c, z.discriminatedUnion("on", [z.object({ on: z.literal(true), terms: z.string().max(60) }), z.object({ on: z.literal(false) })]));
    const { team, user } = c.var.session;
    if (input.on) {
      requireCatalog();
      if (input.terms !== CATALOG_TERMS_VERSION) throw new HTTPException(409, { message: "The sharing terms have changed. Refresh the page and read them again." });
    }
    const { changed, items } = await setCatalogSharing(db, team.id, input.on, user.id);
    if (changed) await audit.team(team.id, user, "team.catalog_sharing_changed", { kind: "team", id: team.id, name: team.name }, { on: input.on, items, ...(input.on ? { terms: input.terms } : {}) });
    return c.json({ available: sharedCatalog, ...(await catalogSharingInfo(db, team.id)) });
  });
  app.put("/library/:id/keep-private", async (c) => {
    requireAdmin(c);
    const { keepPrivate } = await body(c, z.object({ keepPrivate: z.boolean() }));
    const item = await setItemPrivate(db, c.var.session.team.id, c.req.param("id"), keepPrivate);
    await audit.team(c.var.session.team.id, c.var.session.user, "team.catalog_item_changed", { kind: "team", name: [item.brand, item.model].filter(Boolean).join(" ") || item.name }, { keepPrivate });
    return c.json({ ok: true });
  });

  // Proposals: project-level documents (core ProposalDoc) drawn as a PDF in the
  // browser. Images (cover, in and behind text pages) live in the media store under
  // proposals/<project>/; the proposal carries their keys and gets signed links.
  const proposalPrefix = (projectId: string) => `proposals/${projectId}/`;
  /**
   * Keep only images that belong to this project's proposals, or that the
   * proposal already had (a copied project's proposals keep the pictures of
   * the project they were copied from).
   */
  const cleanProposalDoc = (projectId: string, doc: ProposalDoc, held: ProposalDoc | null = null): ProposalDoc => {
    const had = new Set(held ? proposalImageKeys(held) : []);
    const ok = (k: unknown) => typeof k === "string" && !k.includes("..") && (k.startsWith(proposalPrefix(projectId)) || had.has(k));
    const strip = (n: import("@signal/core").RichNode): import("@signal/core").RichNode | null =>
      n.type === "image" && !ok(n.attrs?.key) ? null : { ...n, content: n.content?.map(strip).filter((x): x is import("@signal/core").RichNode => !!x) };
    return {
      ...doc,
      cover: { ...doc.cover, imageKey: ok(doc.cover.imageKey) ? doc.cover.imageKey : null },
      blocks: doc.blocks.map((b) => (b.kind === "text" ? { ...b, body: strip(b.body) ?? { type: "doc", content: [] }, background: b.background && "imageKey" in b.background && !ok(b.background.imageKey) ? undefined : b.background } : b)),
      // Terms are words only: no pictures.
      terms: doc.terms && { ...doc.terms, content: doc.terms.content?.filter((n) => n.type !== "image") },
    };
  };
  const proposalOut = async (c: Context<Env>, p: Awaited<ReturnType<typeof getProposal>>) => {
    const images: Record<string, string> = {};
    if (media) await Promise.all(proposalImageKeys(p.doc).map(async (k) => (images[k] = await media.readUrl(k).catch(() => ""))));
    // Proposals of teams on the free plan carry a "Made with Rigg" footer. The project's team
    // decides, not the viewer's; with no billing record (sample project) it counts as free.
    const owner = await teamOfProject(db, p.projectId);
    const madeWith = PLANS[(owner ? (await getTeamBilling(db, owner))?.effective : undefined) ?? "free"].madeWithMark;
    // The owning team's logo, for the acceptance page.
    const { logoKey, name: teamName } = await teamBrandOfProject(db, p.projectId);
    const logoUrl = await readLogo(logoKey);
    const font = await docFontOf(owner, false);
    const company = { teamId: owner, name: teamName, details: (owner && (await getTeamSettings(db, owner)).company) || {} };
    return { ...p, images, madeWith, logoUrl, company, font, access: accessOf(c) };
  };
  const ProposalInput = z.object({ name: z.string().trim().min(1).max(200).optional(), doc: ProposalDoc.optional() });
  const NewProposalInput = ProposalInput.extend({
    include: ProposalInclude.optional(),
    paper: z.enum(PAPER_SIZE_IDS).optional(),
    orientation: z.enum(["portrait", "landscape"]).optional(),
  });
  app.get("/projects/:id/proposals", async (c) => c.json(await listProposals(db, c.req.param("id"))));
  app.post("/projects/:id/proposals", async (c) => {
    const projectId = c.req.param("id");
    const input = await body(c, NewProposalInput);
    let doc = input.doc;
    if (!doc) {
      const [tree, sheets] = await Promise.all([getProjectTree(db, projectId, productLookup(await listProducts(db))), listBomSheets(db, projectId)]);
      doc = defaultProposalDoc(
        {
          rooms: tree.rooms.map((r) => ({
            id: r.id,
            hasSketch: r.areaCount > 0 || r.objectCount > 0,
            flowmaps: r.options.map((o) => ({ id: o.id, approved: o.status === "approved", updatedAt: new Date(o.updatedAt).toISOString(), hasBom: !!o.bomName, moreBoms: o.moreBoms.map((b) => b.id) })),
          })),
          sheets: sheets.map((sh) => ({ id: sh.id })),
        },
        newId,
        input.include,
      );
      // The team's own header and footer, copied in so a later change doesn't alter this proposal.
      const owner = await teamOfProject(db, projectId);
      const team = owner ? await getTeamSettings(db, owner) : undefined;
      doc = { ...doc, header: team?.proposalHeader, footer: team?.proposalFooter };
    }
    if (input.paper) doc = { ...doc, paper: input.paper };
    if (input.orientation) doc = { ...doc, orientation: input.orientation };
    const existing = await listProposals(db, projectId);
    const name = input.name ?? (existing.length ? `Proposal ${existing.length + 1}` : "Proposal");
    const p = await withProposalAllowance(projectId, () =>
      createProposal(db, { id: newId("pr"), projectId, name, doc: cleanProposalDoc(projectId, doc), userId: c.var.session.user.id }),
    );
    return c.json(await proposalOut(c, p), 201);
  });
  /** The proposal as it prints, for a phone to make the PDF from. `units=points`: iOS prints CSS millimetres too small. */
  app.get("/proposals/:id/print", async (c) => {
    const { p, input } = await proposalInput(c, c.req.param("id"));
    const render = renderProposal({ ...input, units: c.req.query("units") === "points" ? "points" : "css" });
    return c.json({ name: p.name, html: render.html, widthMm: render.widthMm, heightMm: render.heightMm, pageCount: render.pages.length });
  });

  // Rigg Survey's "Create proposal": a budget proposal straight from a room's sketch. The server works
  // out an indicative flowmap and BOM (core indicative.ts) and makes the proposal around them.
  const QuickInput = z.object({ roomType: RoomType });
  const QuickProposalInput = QuickInput.extend({
    /** The budget tiers the client sees, by id; none, just Standard. */
    tiers: z.array(z.string().max(40)).max(10).default([]),
    paper: z.enum(PAPER_SIZE_IDS).optional(),
    /** Made before from this sketch and not sent yet: worked out again in place, and not counted again. */
    replace: z.object({ optionId: z.string().max(100), proposalId: z.string().max(100) }).optional(),
  });
  const quickDesign = async (c: Context<Env>, roomType: RoomType) => {
    const { rights } = c.var.access;
    if (rights && capRight(c.var.baseRole ?? c.var.access.role, rights.flowmap) !== "edit") throw new ForbiddenError("Making a proposal from a sketch adds a flowmap, and you can't edit flowmaps in this project.");
    const room = await getRoom(db, c.req.param("id")!);
    if (room.deletedAt) throw new NotFoundError("This sketch is in Recently Deleted. Restore it from there to open it.");
    const [library, pricing] = await Promise.all([listLibrary(db, c.var.session.team.id), projectPricing(db, room.projectId)]);
    const { design, drawn } = indicativeDesign({ survey: room.survey, roomType, library, pricing, newId });
    if (!design.objects.length) throw new HTTPException(422, { message: "Add equipment to the sketch first, then create the proposal." });
    const priced = (await featureOpen(c.var.access.teamId, "costMargin")) ? design : freezeCosts(emptyDesign(), design);
    const tiers = tierResults(priced, () => undefined, pricing)
      .filter((t) => t.tier.id === BASE_TIER || (!t.problems.length && !tierBlockers(priced, t.tier.id, pricing).unpriced.length))
      .map((t) => ({ id: t.tier.id, name: t.tier.name, ...(t.tier.description ? { description: t.tier.description } : {}), total: t.bom.grandTotal }));
    return { room, design: priced, drawn, tiers, pricing };
  };
  /** What it would come to, by tier. Nothing is saved or counted. */
  app.post("/rooms/:id/quick-proposal/preview", async (c) => {
    const { roomType } = await body(c, QuickInput);
    const { drawn, tiers } = await quickDesign(c, roomType);
    return c.json({ drawn, tiers });
  });
  app.post("/rooms/:id/quick-proposal", async (c) => {
    const input = await body(c, QuickProposalInput);
    const made = await quickDesign(c, input.roomType);
    const { projectId, id: roomId } = made.room;
    const { user } = c.var.session;
    const project = await getProjectTree(db, projectId, productLookup([]));
    const offered = made.tiers.map((t) => t.id);
    const tiers = offered.length > 1 && input.tiers.length ? shownTiers({ budgetTiers: { show: true, shown: input.tiers } }, offered) : [];
    const owner = await teamOfProject(db, projectId);
    const team = owner ? await getTeamSettings(db, owner) : undefined;
    const docFor = (optionId: string): ProposalDoc => ({
      ...indicativeProposalDoc({ roomId, roomName: made.room.name, roomType: input.roomType, projectName: project.name, optionId, drawn: made.drawn, tiers, paper: input.paper }, newId),
      header: team?.proposalHeader,
      footer: team?.proposalFooter,
    });

    if (input.replace) {
      const { optionId, proposalId } = input.replace;
      const [option, proposal] = await Promise.all([getOption(db, optionId), getProposal(db, proposalId)]);
      if (option.roomId !== roomId || option.deletedAt || proposal.projectId !== projectId) throw new NotFoundError("That proposal isn't from this sketch.");
      if (option.status === "approved" || (await activeProposalLink(db, proposalId)) || (await proposalAcceptance(db, proposalId)))
        throw new ConflictError("This proposal has been sent or approved. Create a new one instead.", option.version);
      await snapshotSketch(db, roomId, user.name);
      const saved = await saveDesign(db, optionId, option.version, made.design, user.name || user.email);
      const reviewed = await markOptionReviewed(db, optionId, undefined, user.name);
      opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, null);
      const p = await updateProposal(db, proposalId, { doc: docFor(optionId) });
      if (made.room.type !== input.roomType) await renameRoom(db, roomId, { type: input.roomType });
      return c.json({ option: { ...reviewed, pricing: made.pricing }, proposalId: p.id, drawn: made.drawn, tiers: made.tiers });
    }

    const names = project.rooms.find((r) => r.id === roomId)?.options.map((o) => o.name) ?? [];
    const name = names.includes("Indicative") ? nextName("Indicative", [...names, "Indicative 1"]) : "Indicative";
    const existing = await listProposals(db, projectId);
    const { option, proposal } = await withProposalAllowance(projectId, async () => {
      const { versionCreated, ...option } = await createOption(db, { id: newId("opt"), roomId, name, design: made.design }, user.name);
      if (versionCreated) await audit.item(user, "sketch", roomId, "sketch.version_created", { version: option.basedOnRev });
      const taken = new Set(existing.map((x) => x.name));
      const base = `${made.room.name} budget`.slice(0, 190);
      const proposal = await createProposal(db, { id: newId("pr"), projectId, name: taken.has(base) ? nextName(base, [...taken, `${base} 1`]) : base, doc: docFor(option.id), userId: user.id });
      return { option, proposal };
    });
    if (made.room.type !== input.roomType) await renameRoom(db, roomId, { type: input.roomType });
    await audit.item(user, "flowmap", option.id, "flowmap.created", { sketch: made.room.sketchName || "Sketch", version: option.basedOnRev });
    return c.json({ option: { ...option, pricing: made.pricing }, proposalId: proposal.id, drawn: made.drawn, tiers: made.tiers }, 201);
  });
  app.get("/proposals/:id", async (c) => c.json(await proposalOut(c, await getProposal(db, c.req.param("id")))));
  app.patch("/proposals/:id", async (c) => {
    const input = await body(c, ProposalInput);
    const projectId = c.var.access.projectId;
    const held = input.doc ? (await getProposal(db, c.req.param("id"))).doc : null;
    const p = await updateProposal(db, c.req.param("id"), { name: input.name, doc: input.doc && cleanProposalDoc(projectId, input.doc, held) });
    return c.json(await proposalOut(c, p));
  });
  app.post("/proposals/:id/duplicate", async (c) => {
    const src = await getProposal(db, c.req.param("id"));
    const p = await withProposalAllowance(src.projectId, () =>
      createProposal(db, { id: newId("pr"), projectId: src.projectId, name: `${src.name} copy`, doc: src.doc, userId: c.var.session.user.id }),
    );
    return c.json(await proposalOut(c, p), 201);
  });
  // The proposal's client link (see the public /p routes). Only people who can edit see its token.
  const linkOut = async (c: Context<Env>, link: Awaited<ReturnType<typeof activeProposalLink>>) => {
    const accepted = await proposalAcceptance(db, c.req.param("id")!);
    const editable = c.var.access.role === "edit";
    // Every signed acceptance, newest first, with what was accepted. Where from and the browser are for editors only.
    const acceptances = (await proposalAcceptanceHistory(db, c.req.param("id")!)).map((a) => (editable ? a : { ...a, ip: "", userAgent: "" }));
    const team = await teamOfProject(db, c.var.access.projectId);
    // On Free the link lets the client read the proposal; accepting it online needs a paid plan.
    const signOff = !team || (await featureOpen(team, "signedAcceptance"));
    return { link: link && { ...link, token: editable ? link.token : "", url: editable ? `${appUrl(c)}/p/${link.token}` : "" }, accepted, acceptances, signOff, bomWarnings: await bomWarningsOf(c.req.param("id")!) };
  };
  /**
   * Flowmaps the proposal shows whose BOM still has unresolved differences
   * from the map (warnings a re-linked BOM left): worth a look before the
   * client sees it. It warns; it doesn't stop the link.
   */
  const bomWarningsOf = async (proposalId: string) => {
    const p = await getProposal(db, proposalId);
    const ids = [...new Set(p.doc.blocks.flatMap((b) => blockOptionId(b) ?? []))];
    const out: { optionId: string; name: string; bomName: string; count: number }[] = [];
    for (const id of ids) {
      const o = await getOption(db, id).catch(() => null);
      if (!o || o.deletedAt || (await projectOfOption(db, o.id)) !== p.projectId) continue;
      const count = o.design.bomFlags?.length ?? 0;
      if (count) out.push({ optionId: o.id, name: o.name, bomName: linkedBoms(o.design)[0]?.name || `${o.name} BOM`, count });
    }
    return out;
  };
  app.get("/proposals/:id/client-link", async (c) => c.json(await linkOut(c, await activeProposalLink(db, c.req.param("id")))));
  app.post("/proposals/:id/client-link", async (c) => {
    const { user } = c.var.session;
    const { link, created } = await createProposalLink(db, { proposalId: c.req.param("id"), createdBy: { id: user.id, name: user.name || user.email } });
    if (created) await audit.item(user, "project", c.var.access.projectId, "project.proposal_link_created", { proposalId: c.req.param("id"), linkId: link.id });
    return c.json(await linkOut(c, link), created ? 201 : 200);
  });
  app.delete("/proposals/:id/client-link", async (c) => {
    const link = await revokeProposalLink(db, c.req.param("id"));
    if (!link) throw new NotFoundError("This proposal has no client link to withdraw.");
    await audit.item(c.var.session.user, "project", c.var.access.projectId, "project.proposal_link_revoked", { proposalId: c.req.param("id"), linkId: link.id });
    return c.json(await linkOut(c, null));
  });
  /**
   * The proposal drawn as it prints, for its client link: the same document
   * the editor draws, with its images signed. Parts whose room or flowmap is
   * gone are left out, as in the editor.
   */
  const STATUS_WORD: Record<string, string> = { mapping: "Mapping", bom_review: "BOM review", approved: "Approved" };
  const proposalInput = async (c: Context, proposalId: string) => {
    const p = await getProposal(db, proposalId);
    const accepted = await proposalAcceptance(db, proposalId);
    const history = await proposalAcceptanceHistory(db, proposalId);
    const lookup = productLookup(await listProducts(db));
    const tree = await getProjectTree(db, p.projectId, lookup);
    const rooms: ProposalDocInput["rooms"] = {};
    for (const r of tree.rooms) rooms[r.id] = { name: r.name, code: r.code, description: r.description, survey: emptyDesign() };
    const flowmaps: ProposalDocInput["flowmaps"] = {};
    const bomSheets: NonNullable<ProposalDocInput["bomSheets"]> = {};
    const keep = await Promise.all(
      p.doc.blocks.map(async (b) => {
        try {
          if (b.kind === "sketch") {
            const r = await getRoom(db, b.roomId);
            if (r.projectId !== p.projectId || r.deletedAt) return false;
            rooms[r.id] = { ...rooms[r.id]!, survey: { ...r.survey, comments: [] } };
          } else if (b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks") {
            const o = await getOption(db, b.optionId);
            if (o.deletedAt || !rooms[o.roomId]) return false;
            flowmaps[o.id] = { name: o.name, roomId: o.roomId, status: STATUS_WORD[o.status] ?? o.status, version: o.version, design: { ...o.design, comments: [] } };
          } else if (b.kind === "bomSheet") {
            const sh = await getBomSheet(db, b.sheetId);
            if (sh.projectId !== p.projectId) return false;
            bomSheets[sh.id] = { name: sh.name, doc: sh.doc };
          }
          return true;
        } catch {
          return false;
        }
      }),
    );
    const images: Record<string, string> = Object.fromEntries(COVER_PICTURES.map((x) => [x.key, `${appUrl(c)}/proposal-covers/${x.file}`]));
    if (media) await Promise.all(proposalImageKeys(p.doc).map(async (k) => (images[k] = await media.readUrl(k).catch(() => ""))));
    const owner = await teamOfProject(db, p.projectId);
    const madeWith = PLANS[(owner ? (await getTeamBilling(db, owner))?.effective : undefined) ?? "free"].madeWithMark;
    const { name: companyName, logoKey } = await teamBrandOfProject(db, p.projectId);
    const companyLogo = await readLogo(logoKey);
    const details = owner ? (await getTeamSettings(db, owner)).company : undefined;
    const input: ProposalDocInput = {
      doc: { ...p.doc, blocks: p.doc.blocks.filter((_, i) => keep[i]) },
      name: p.name,
      companyName: companyName || undefined,
      companyLogo: companyLogo || undefined,
      brandLogos: `${appUrl(c)}/brand-logos/`,
      companyWebsite: details?.website,
      companyLegalName: details?.legalName,
      companyAddress: details?.address,
      preparedBy: p.createdByName || undefined,
      project: { name: tree.name, client: tree.client, site: tree.site, description: tree.description },
      rooms,
      flowmaps,
      bomSheets,
      lookup,
      pricing: tree.resolvedPricing,
      images,
      madeWith,
      font: toDocFont(await docFontOf(owner, true)),
      accepted: accepted ?? undefined,
      acceptances: [...history].reverse().map((a) => ({ id: a.id, name: a.name, at: a.at, snapshot: a.snapshot })),
      choiceUrl: await choiceUrlOf(c, p),
    };
    return { p, input, tree, accepted, history, owner, companyName, madeWith };
  };
  /** A budget proposal made from a sketch isn't the final design, so it can't be accepted online unless the team adds an acceptance page. */
  const takesAcceptance = (input: ProposalDocInput) => !isBudgetProposal(input) || input.doc.blocks.some((b) => b.kind === "acceptance");
  const proposalForClient = async (c: Context, proposalId: string) => {
    const { p, input, tree, accepted, history, owner, companyName } = await proposalInput(c, proposalId);
    const render = renderProposal(input);
    const snapshot = proposalPricedSnapshot(input);
    // Accepted already, but changed since (a change order, a new price): the client can accept again.
    const last = history[0];
    const changedSinceAccepted = !!last && (new Date(p.updatedAt) > new Date(last.at) || diffPricedSnapshots(last.snapshot, snapshot).changed);
    const terms = p.doc.terms && richPlainText(p.doc.terms).trim() ? p.doc.terms : null;
    const termsText = terms ? richPlainText(terms).trim() : DEFAULT_PROPOSAL_TERMS;
    return {
      p,
      snapshot,
      termsText,
      takesAcceptance: takesAcceptance(input),
      out: {
        name: p.name,
        project: { name: tree.name, client: tree.client },
        company: companyName,
        html: render.html,
        pageCount: render.pages.length,
        widthMm: render.widthMm,
        heightMm: render.heightMm,
        accepted: accepted && { name: accepted.name, at: accepted.at, initials: accepted.initials ?? "" },
        changedSinceAccepted,
        validUntil: p.doc.validUntil ?? null,
        expired: proposalExpired(p.doc.validUntil),
        /** The terms as safe HTML (only known rich text is drawn). */
        termsHtml: terms ? richHtml(terms) : `<p>${DEFAULT_PROPOSAL_TERMS}</p>`,
        /** False when the team's plan has no online sign-off: the client reads it and accepts with the team. */
        canAccept: takesAcceptance(input) && (!owner || (await featureOpen(owner, "signedAcceptance"))),
      },
    };
  };

  // ------------------------------------------------- the client's choice
  // The team sends a page where the client mixes the proposal's budget tiers
  // (/c/<token>, no account). What they send waits for the team: approving it
  // puts the chosen products on the flowmaps; nothing changes until then.
  /** Where the client chooses, to print in the proposal: while the link is live and nothing has been approved. */
  const choiceUrlOf = async (c: Context, p: { id: string; doc: ProposalDoc }) => {
    const link = await activeChoiceLink(db, p.id);
    if (!link || proposalExpired(p.doc.validUntil) || (await latestChoiceAnswer(db, link.id))?.state === "approved") return undefined;
    return `${appUrl(c)}/c/${link.token}`;
  };
  /** The proposal's choice link and what came back, for the team. Only people who can edit see the link, margins and where answers came from. */
  const choiceOut = async (c: Context<Env>) => {
    const proposalId = c.req.param("id")!;
    const editable = c.var.access.role === "edit";
    const [link, answers, { p, input }] = await Promise.all([activeChoiceLink(db, proposalId), choiceAnswersOf(db, proposalId), proposalInput(c, proposalId)]);
    const offer = proposalChoiceOffer(input);
    const waiting = answers.find((a) => a.state === "pending" && a.linkId === link?.id);
    let review = null;
    if (waiting && link) {
      const outcome = applyChoice(input, waiting.picks);
      const titles = new Map(link.offer.rooms.flatMap((r) => r.items.map((i) => [i.id, `${i.title}, ${r.name}`])));
      const locked = await lockedFlowmaps(Object.keys(outcome.flowmaps));
      const s = outcome.sums;
      review = {
        answerId: waiting.id,
        total: s?.total ?? null,
        ...(editable && s ? { margin: s.margin, marginPercent: s.marginPercent, uncosted: s.uncosted } : {}),
        missing: outcome.missing.map((x) => titles.get(x) ?? "A device"),
        issues: outcome.issues,
        locked,
      };
    }
    return {
      /** Something in the proposal has a priced alternative. */
      available: !!offer,
      link: link && {
        id: link.id,
        url: editable ? `${appUrl(c)}/c/${link.token}` : "",
        createdByName: link.createdByName,
        sentAt: link.sentAt.toISOString(),
        /** The proposal's prices or alternatives have changed since the client was sent them. */
        outdated: !offer || !sameOffer(offer, link.offer),
        expired: proposalExpired(p.doc.validUntil),
      },
      answers: answers.map((a) => ({
        id: a.id,
        name: a.name,
        email: a.email,
        note: a.note,
        changes: a.changes,
        total: a.total,
        state: a.state,
        reply: a.reply,
        answeredByName: a.answeredByName,
        answeredAt: a.answeredAt?.toISOString() ?? null,
        at: a.createdAt.toISOString(),
        ip: editable ? a.ip : "",
      })),
      review,
    };
  };
  /** Flowmaps that can't change until someone reopens them. */
  const lockedFlowmaps = async (ids: string[]) => (await Promise.all(ids.map((id) => getOption(db, id)))).filter((o) => o.status === "approved").map((o) => ({ optionId: o.id, name: o.name }));
  const choiceMoved = (e: unknown): never => {
    if (e instanceof ChoiceMovedOnError) throw new HTTPException(409, { message: e.message });
    throw e;
  };
  app.get("/proposals/:id/choice", async (c) => c.json(await choiceOut(c)));
  // Make the link, or put today's prices on the one there is.
  app.post("/proposals/:id/choice", async (c) => {
    const { user } = c.var.session;
    const { p, input } = await proposalInput(c, c.req.param("id"));
    if (proposalExpired(p.doc.validUntil)) throw new HTTPException(409, { message: "This proposal has expired. Set a new valid-until date first." });
    const offer = proposalChoiceOffer(input);
    if (!offer) throw new HTTPException(409, { message: "There's nothing for the client to choose yet. A tier needs a pick for every device on the flowmaps in this proposal, and a price for each." });
    const { link, created } = await sendChoiceOffer(db, { proposalId: p.id, offer, createdBy: { id: user.id, name: user.name || user.email } });
    await audit.item(user, "project", p.projectId, created ? "project.choice_link_created" : "project.choice_link_updated", { proposalId: p.id, proposal: p.name, linkId: link.id });
    return c.json(await choiceOut(c), created ? 201 : 200);
  });
  app.delete("/proposals/:id/choice", async (c) => {
    const link = await revokeChoiceLink(db, c.req.param("id"));
    if (!link) throw new NotFoundError("This proposal has no choice link to withdraw.");
    const p = await getProposal(db, c.req.param("id"));
    await audit.item(c.var.session.user, "project", p.projectId, "project.choice_link_revoked", { proposalId: p.id, proposal: p.name, linkId: link.id });
    return c.json(await choiceOut(c));
  });
  /** The choice waiting on this proposal, when it's the one asked about. */
  const waitingChoice = async (proposalId: string, answerId: string) => {
    const link = await activeChoiceLink(db, proposalId);
    const last = link && (await latestChoiceAnswer(db, link.id));
    if (!last || last.id !== answerId || last.state !== "pending") throw new HTTPException(409, { message: "This choice was answered or replaced while you were looking at it. Reload to see where it stands." });
    return last;
  };
  app.post("/proposals/:id/choice/:answer/approve", async (c) => {
    const { user } = c.var.session;
    // It changes flowmaps, so a seat that can't edit them can't approve it.
    const { rights } = c.var.access;
    if (rights && capRight(c.var.baseRole ?? c.var.access.role, rights.flowmap) !== "edit") throw new ForbiddenError("Approving a choice changes the flowmap. Ask someone who can edit flowmaps to approve it.");
    const waiting = await waitingChoice(c.req.param("id"), c.req.param("answer"));
    const { p, input } = await proposalInput(c, c.req.param("id"));
    const outcome = applyChoice(input, waiting.picks);
    if (outcome.missing.length) throw new HTTPException(409, { message: "Something the client chose is no longer on the flowmap. Send the choice back, or send new prices." });
    const locked = await lockedFlowmaps(Object.keys(outcome.flowmaps));
    if (locked.length) throw new HTTPException(409, { message: `${locked.map((o) => o.name).join(", ")} is approved and can't change. Reopen it first.` });
    const by = user.name || user.email;
    // Comments aren't part of the proposal's copy, so they come from the flowmap itself.
    const designs = await Promise.all(
      Object.entries(outcome.flowmaps).map(async ([optionId, design]) => {
        const o = await getOption(db, optionId);
        if (o.version !== input.flowmaps[optionId]!.version) throw new ConflictError(`${o.name} was just edited. Try again.`, o.version);
        const tier = teamTiers(input.pricing).find((t) => t.id === outcome.tiers[optionId]);
        // The budget is approved: from here on the flowmap shows these products, and its tiers are settled.
        const settled = lockBudget(design, { ...(tier ? { tier: tier.id, name: tier.name } : {}), client: waiting.name, at: new Date().toISOString() });
        return { optionId, version: o.version, design: { ...settled, comments: o.design.comments } };
      }),
    );
    const { saved } = await approveChoice(db, waiting.id, { designs, by, client: waiting.name }).catch(choiceMoved);
    for (const o of saved) {
      opts.live?.broadcast(o.id, { version: o.version, design: o.design, status: o.status }, null);
      await emit("flowmap", o.id, "flowmap.changed", user);
    }
    await audit.item(user, "project", p.projectId, "project.choice_approved", { proposalId: p.id, proposal: p.name, client: waiting.name, total: outcome.sums?.total, answerId: waiting.id });
    return c.json(await choiceOut(c));
  });
  app.post("/proposals/:id/choice/:answer/send-back", async (c) => {
    const { user } = c.var.session;
    const { note } = await body(c, z.object({ note: z.string().trim().min(1).max(2000) }));
    const waiting = await waitingChoice(c.req.param("id"), c.req.param("answer"));
    await sendBackChoice(db, waiting.id, { reply: note, by: user.name || user.email }).catch(choiceMoved);
    const p = await getProposal(db, c.req.param("id"));
    await audit.item(user, "project", p.projectId, "project.choice_sent_back", { proposalId: p.id, proposal: p.name, client: waiting.name, note, answerId: waiting.id });
    return c.json(await choiceOut(c));
  });

  app.delete("/proposals/:id", async (c) => {
    // Images stay in storage: a copy of the proposal may still use them.
    await deleteProposal(db, c.var.access.projectId, c.req.param("id"));
    return c.json({ ok: true });
  });
  app.post("/proposals/:id/images/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `${proposalPrefix(c.var.access.projectId)}${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_CANVAS_IMAGE_BYTES, ...(await media.uploadForm(key, contentType, MAX_CANVAS_IMAGE_BYTES)) });
  });
  app.get("/proposals/:id/image", async (c) => {
    const key = c.req.query("key") ?? "";
    const held = proposalImageKeys((await getProposal(db, c.req.param("id"))).doc);
    if (key.includes("..") || !(key.startsWith(proposalPrefix(c.var.access.projectId)) || held.includes(key))) throw new NotFoundError("No such picture");
    if (!media) throw new HTTPException(503, { message: "Image uploads aren't available yet." });
    if (!(await media.exists(key))) throw new NotFoundError("No such picture");
    return c.json({ url: await media.readUrl(key) });
  });

  // Room templates: a room's sketch and flowmaps saved by the team, to start
  // new rooms from in any of its projects. Saved into the saver's own team.
  app.get("/templates", async (c) => c.json(await listRoomTemplates(db, c.var.session.team.id)));
  app.get("/templates/:id/design", async (c) =>
    c.json(await templateFlowmapDesign(db, { templateId: c.req.param("id"), teamId: c.var.session.team.id, newId })),
  );
  app.patch("/templates/:id", async (c) => {
    const { name } = await body(c, NameInput);
    return c.json(await renameRoomTemplate(db, c.var.session.team.id, c.req.param("id"), name));
  });
  app.delete("/templates/:id", async (c) => {
    const teamId = c.var.session.team.id;
    const mine = (await listRoomTemplates(db, teamId)).find((t) => t.id === c.req.param("id"));
    if (!mine) throw new NotFoundError("Template not found");
    if (mine.createdById !== c.var.session.user.id && !isAdmin(c)) throw new ForbiddenError("Only whoever saved this template, or a team owner or admin, can delete it.");
    const gone = await deleteRoomTemplate(db, teamId, mine.id);
    await audit.team(teamId, c.var.session.user, "team.template_deleted", { kind: "template", id: mine.id, name: gone.name });
    return c.json({ ok: true });
  });

  // The signed-in person's dashboard: files they opened lately, and what they starred.
  // A seat type that hides sketches or flowmaps hides them here too.
  const seesKind = (c: Context<Env>, kind: "survey" | "option" | "flowmap" | "project" | "object", source?: string) => {
    const r = c.var.session.rights;
    if (kind === "survey" || (kind === "object" && source === "survey")) return r.sketch !== "none";
    if (kind === "option" || kind === "flowmap" || kind === "object") return r.flowmap !== "none";
    return true;
  };
  app.get("/me/files", async (c) => {
    const files = await listMyFiles(db, c.var.session.user.id, c.var.session.team.id, await allowedIds(c));
    return c.json({ ...files, recent: files.recent.filter((f) => seesKind(c, f.kind)), favorites: files.favorites.filter((f) => seesKind(c, f.kind)) });
  });
  // Dashboard search across the team's projects, surveys, flowmaps and what's drawn in them.
  app.get("/search", async (c) => {
    const q = c.req.query("q") ?? "";
    const limit = Math.min(Math.max(Number(c.req.query("limit")) || 8, 1), 500);
    const found = await searchTeam(db, c.var.session.team.id, q, await listProducts(db), limit, await allowedIds(c));
    const hits = found.hits.filter((h) => seesKind(c, h.kind, h.source));
    if (hits.length === found.hits.length) return c.json(found);
    const counts = { ...found.counts };
    for (const h of found.hits) if (!hits.includes(h)) counts[h.kind] = Math.max(0, counts[h.kind] - 1);
    return c.json({ ...found, hits, total: hits.length, counts });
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
  // Delete my account. GET says what will happen (teams deleted, teams left,
  // anything blocking it); POST, with { confirm: "DELETE" }, does it: paid
  // subscriptions of teams that go with the account are cancelled first.
  app.get("/me/deletion", async (c) => c.json(await planAccountDeletion(db, c.var.session.user.id)));
  app.post("/me/delete", async (c) => {
    const { confirm } = await body(c, DeleteAccountInput);
    if (confirm !== "DELETE") throw new HTTPException(400, { message: 'Type DELETE to confirm.' });
    const me = c.var.session.user;
    const plan = await planAccountDeletion(db, me.id);
    if (plan.blockers.length) throw new HTTPException(409, { message: plan.blockers.join(" ") });
    for (const t of plan.teamsDeleted) {
      if (!t.subscriptionId) continue;
      try {
        await billing.cancelNow(t.subscriptionId);
      } catch (e) {
        console.error("delete account: cancel subscription", t.id, e);
        throw new HTTPException(409, { message: `Couldn't cancel ${t.name}'s subscription. Cancel it in Billing on the web, then delete your account.` });
      }
    }
    for (const t of plan.teamsLeft)
      await audit.team(t.id, me, "team.member_left", { kind: "member", id: me.id, name: me.name || me.email }, { email: me.email, accountDeleted: true, projectsMoved: t.projects });
    await deleteAccount(db, me.id, plan);
    for (const t of plan.teamsLeft) await billing.syncSeats(t.id);
    console.info("account deleted", { user: me.id, teamsDeleted: plan.teamsDeleted.map((t) => t.id), teamsLeft: plan.teamsLeft.map((t) => t.id) });
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true, teamsDeleted: plan.teamsDeleted.length, teamsLeft: plan.teamsLeft.length });
  });
  app.delete("/me/recent/:kind/:id", async (c) => {
    const kind = z.enum(["project", "survey", "option"]).parse(c.req.param("kind"));
    await clearOpened(db, c.var.session.user.id, kind, c.req.param("id"));
    return c.json({ ok: true });
  });

  // "survey" marks are kept by room id. The team checks above cover every one of these paths.
  const marks = [
    ["projects", "project", "project"],
    ["rooms", "survey", "sketch"],
    ["options", "option", "flowmap"],
  ] as const;
  for (const [path, kind, auditKind] of marks) {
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
      await audit.item(c.var.session.user, auditKind, c.req.param("id"), `${auditKind}.trashed`);
      return c.json({ ok: true });
    });
    app.post(`/${path}/:id/restore`, async (c) => {
      if (kind === "project") {
        const teamId = await teamOfProject(db, c.req.param("id"));
        if (teamId) await limit(teamId, "projects");
      }
      await restoreFromTrash(db, kind, c.req.param("id"));
      await audit.item(c.var.session.user, auditKind, c.req.param("id"), `${auditKind}.restored`);
      return c.json({ ok: true });
    });
    // Files made on the person's device (PDFs, CSVs): the app reports them for the audit log.
    // Anyone who can open the file can export it, viewers too.
    app.post(`/${path}/:id/exported`, async (c) => {
      const { format, what, advanced } = await body(c, ExportedInput);
      // The app asks before it makes one of these; the plan is the one of the team that owns the project.
      if (advanced || ADVANCED_EXPORT_FORMATS.has(format)) await limitFeature(c.var.access.teamId, "advancedExport");
      await audit.item(c.var.session.user, auditKind, c.req.param("id"), `${auditKind}.exported`, { format, ...(what ? { what } : {}) });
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
    const before = (await auditTarget(db, "project", c.req.param("id")))?.project.name;
    await renameProject(db, c.req.param("id"), name);
    if (before !== name) await audit.item(c.var.session.user, "project", c.req.param("id"), "project.renamed", { from: before });
    return c.json(await card(c, c.req.param("id")));
  });
  // The project's BOM currency and taxes. Fields left out follow the team.
  // The team's side comes from the team that owns the project, also for people from other teams.
  app.get("/projects/:id/pricing", async (c) => {
    const [settings, tree] = await Promise.all([getTeamSettings(db, c.var.access.teamId), getProjectRow(db, c.req.param("id"))]);
    return c.json({
      project: tree.pricing,
      team: { currency: settings.currency ?? DEFAULT_CURRENCY, exchangeRates: settings.exchangeRates ?? {}, taxRates: settings.taxRates ?? [] },
      resolved: await projectPricing(db, c.req.param("id")),
    });
  });
  app.put("/projects/:id/pricing", async (c) => {
    const input = await body(c, ProjectPricing);
    const settings = await getTeamSettings(db, c.var.access.teamId);
    const known = new Set((settings.taxRates ?? []).map((t) => t.id));
    const pricing: ProjectPricing = {
      ...(input.currency ? { currency: input.currency } : {}),
      ...(input.taxIds ? { taxIds: input.taxIds.filter((id) => known.has(id)) } : {}),
    };
    await setProjectPricing(db, c.req.param("id"), pricing);
    return c.json(await projectPricing(db, c.req.param("id")));
  });
  // Copies: a whole project, a room (sketch and flowmaps), or a flowmap in its room.
  app.post("/projects/:id/duplicate", async (c) => {
    // A copy goes to the copier's own team, also when the project was shared from another one.
    await limit(c.var.session.team.id, "projects");
    const copy = await duplicateProject(db, c.req.param("id"), newId, c.var.session.team.id, c.var.session.user.id);
    await audit.item(c.var.session.user, "project", copy.id, "project.created", { copyOf: c.req.param("id") });
    return c.json(await card(c, copy.id), 201);
  });
  app.post("/rooms/:id/duplicate", async (c) => {
    const copy = await duplicateRoom(db, c.req.param("id"), newId);
    await audit.item(c.var.session.user, "sketch", copy.id, "sketch.created", { copyOf: c.req.param("id") });
    return c.json(copy, 201);
  });
  // Move a room (its sketch and flowmaps) to another project of the team you can edit.
  app.post("/rooms/:id/move", async (c) => {
    const { projectId } = await body(c, MoveInput);
    const to = await projectAccess(db, viewer(c), projectId);
    if (!to) throw new NotFoundError("Project not found");
    if (to.role !== "edit") throw new ForbiddenError("You can view that project but not edit it, so nothing can be moved into it.");
    const before = await getRoom(db, c.req.param("id"));
    const row = await moveRoom(db, before.id, projectId);
    if (before.projectId !== projectId) await audit.item(c.var.session.user, "sketch", row.id, "sketch.moved", { from: before.projectId, to: projectId });
    return c.json(row);
  });
  app.post("/options/:id/duplicate", async (c) => {
    const copy = await duplicateOption(db, c.req.param("id"), newId("opt"));
    await audit.item(c.var.session.user, "flowmap", copy.id, "flowmap.created", { copyOf: c.req.param("id") });
    return c.json(copy, 201);
  });
  app.patch("/options/:id", async (c) => {
    const { name } = await body(c, NameInput);
    const before = (await getOption(db, c.req.param("id"))).name;
    const row = await renameOption(db, c.req.param("id"), name);
    if (before !== name) await audit.item(c.var.session.user, "flowmap", row.id, "flowmap.renamed", { from: before });
    return c.json(row);
  });
  app.post("/projects", async (c) => {
    const input = await body(c, ProjectInput);
    await limit(c.var.session.team.id, "projects");
    const row = await createProject(db, { ...input, id: input.id ?? newId("prj"), teamId: c.var.session.team.id, ownerId: c.var.session.user.id });
    await audit.item(c.var.session.user, "project", row.id, "project.created");
    return c.json(row, 201);
  });
  // A copy of the sample project ("Frankfurt HQ Refit") in the team, to explore.
  app.post("/sample-project", async (c) => {
    await limit(c.var.session.team.id, "projects");
    const id = await seedSampleProject(db, { teamId: c.var.session.team.id, ownerId: c.var.session.user.id, suffix: randomUUID().replace(/-/g, "").slice(0, 8) });
    await audit.item(c.var.session.user, "project", id, "project.created", { sample: true });
    return c.json(await card(c, id), 201);
  });
  // Hand a project to someone else in its team: its owner, or the team's owners and admins.
  app.put("/projects/:id/owner", async (c) => {
    const id = c.req.param("id");
    const { userId } = await body(c, z.object({ userId: z.string().min(1).max(100) }));
    const sharing = await getSharing(db, id);
    if (c.var.access.via !== "admin" && sharing.owner?.id !== c.var.session.user.id)
      throw new ForbiddenError("Only the project's owner and the team's owners and admins can hand it over.");
    const { from } = await transferProject(db, id, userId);
    const after = await getSharing(db, id);
    if (from !== userId)
      await audit.item(c.var.session.user, "project", id, "project.owner_changed", {
        from: sharing.owner ? sharing.owner.name || sharing.owner.email : null,
        to: after.owner ? after.owner.name || after.owner.email : null,
      });
    return c.json({ ...after, canShare: true });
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
    if (previous && previous !== key && !isDefaultAvatarKey(previous) && media) await media.remove(previous).catch((e) => console.error("media", e));
    return c.json(await card(c, id));
  });
  // Open tabs poll this to offer "New updates · Sync" when the project changed elsewhere.
  app.get("/projects/:id/stamp", async (c) => c.json({ stamp: await projectStamp(db, c.req.param("id")) }));
  app.get("/projects/:id", async (c) =>
    c.json({ ...(await getProjectTree(db, c.req.param("id"), productLookup(await listProducts(db)))), access: accessOf(c) }),
  );

  // Sharing: who has access to a project, and how. Anyone with access can see it; changing it needs edit.
  app.get("/projects/:id/share", async (c) => c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: c.var.access.canShare }));
  app.put("/projects/:id/share", async (c) => {
    const { generalAccess, generalRole } = await body(c, GeneralAccessInput);
    const before = await getSharing(db, c.req.param("id"));
    if (generalAccess === "link" && before.generalAccess !== "link" && !before.linkSharing)
      throw new HTTPException(400, { message: `${before.teamName}'s admins have turned off sharing by link. Invite people by email instead.` });
    await setGeneralAccess(db, c.req.param("id"), generalAccess, generalRole);
    if (before.generalAccess !== generalAccess || before.generalRole !== generalRole)
      await audit.item(c.var.session.user, "project", c.req.param("id"), "project.access_changed", {
        from: { access: before.generalAccess, role: before.generalRole },
        to: { access: generalAccess, role: generalRole },
      });
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.post("/projects/:id/share/invites", async (c) => {
    const { emails, role } = await body(c, ShareInviteInput);
    const id = c.req.param("id");
    const added = await inviteToProject(db, id, emails, role, c.var.session.user.id);
    const sharing = await getSharing(db, id);
    await audit.item(c.var.session.user, "project", id, "project.shared", { emails: [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))], role });
    const from = c.var.session.user.name || c.var.session.user.email;
    // People who already have an account get it in their inbox too; their settings decide the email.
    const accounts = added.length ? await usersByEmail(db, added) : [];
    await notify(accounts.map((u) => ({ userId: u.id, reason: "shared" as const, actorId: c.var.session.user.id, actorName: from, projectId: id, title: sharing.projectName, body: role === "edit" ? "Can edit" : "Can view" })));
    const prefs = await prefsOf(db, accounts.map((u) => u.id));
    const quiet = new Set(accounts.filter((u) => !wantsEmail(prefs.get(u.id)!, "shared")).map((u) => u.email));
    for (const email of added.filter((e) => !quiet.has(e)))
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
    const email = decodeURIComponent(c.req.param("email")).toLowerCase();
    await setProjectMemberRole(db, c.req.param("id"), email, role);
    await audit.item(c.var.session.user, "project", c.req.param("id"), "project.share_role_changed", { email, role });
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.delete("/projects/:id/share/members/:email", async (c) => {
    const email = decodeURIComponent(c.req.param("email")).toLowerCase();
    await removeProjectMember(db, c.req.param("id"), email);
    await audit.item(c.var.session.user, "project", c.req.param("id"), "project.unshared", { email });
    return c.json({ ...(await getSharing(db, c.req.param("id"))), canShare: true });
  });
  app.post("/projects/:id/rooms", async (c) => {
    const input = await body(c, RoomInput);
    const row = await createRoom(db, { ...input, id: input.id ?? newId("rm"), projectId: c.req.param("id") });
    await audit.item(c.var.session.user, "sketch", row.id, "sketch.created");
    return c.json(row, 201);
  });
  app.post("/projects/:id/rooms/from-template", async (c) => {
    const { templateId, name } = await body(c, FromTemplateInput);
    const teamId = c.var.session.team.id;
    const template = templateName(templateId) ?? (await listRoomTemplates(db, teamId)).find((t) => t.id === templateId)?.name;
    if (!template) throw new NotFoundError("Template not found");
    const { optionIds: _ids, ...row } = await createRoomFromTemplate(db, { templateId, teamId, projectId: c.req.param("id"), name, newId });
    await audit.item(c.var.session.user, "sketch", row.id, "sketch.created", { fromTemplate: template });
    return c.json(row, 201);
  });
  app.post("/rooms/:id/template", async (c) => {
    const { name } = await body(c, NameInput);
    const room = await getRoom(db, c.req.param("id"));
    const teamId = c.var.session.team.id;
    const t = await saveRoomAsTemplate(db, { id: newId("tpl"), teamId, roomId: room.id, name, userId: c.var.session.user.id });
    await audit.team(teamId, c.var.session.user, "team.template_saved", { kind: "template", id: t.id, name: t.name }, { fromRoom: room.name });
    return c.json(t, 201);
  });
  // Room survey (drawn on mobile)
  app.get("/rooms/:id", async (c) => {
    const room = await getRoom(db, c.req.param("id"));
    if (room.deletedAt) throw new NotFoundError("This sketch is in Recently Deleted. Restore it from there to open it.");
    return c.json({ ...room, access: accessOf(c), advancedExport: await featureOpen(c.var.access.teamId, "advancedExport") });
  });
  app.get("/rooms/:id/version", async (c) => c.json({ surveyVersion: await roomVersion(db, c.req.param("id")) }));
  app.patch("/rooms/:id", async (c) => {
    const { name, sketchName, type } = await body(c, RenameRoomInput);
    return c.json(await renameRoom(db, c.req.param("id"), { name, sketchName, type }));
  });
  app.put("/rooms/:id/survey", async (c) => {
    const { baseVersion, survey: incoming, places, siteWork, connectors, sizes } = await body(c, SaveSurveyInput);
    let survey = incoming;
    // The mobile app from before revision tables drops them on save: keep the stored ones.
    if (survey.revisions === undefined) {
      const stored = (await getRoom(db, c.req.param("id"))).survey.revisions;
      if (stored) survey = { ...survey, revisions: stored };
    }
    if (!places || !siteWork || !connectors || !sizes) {
      const { survey: stored } = await getRoom(db, c.req.param("id"));
      if (!places) survey = keepPlaces(stored, survey);
      if (!siteWork) survey = keepSiteWork(stored, survey);
      if (!connectors) survey = keepConnectors(stored, survey);
      if (!sizes) survey = keepSizes(stored, survey);
    }
    const saved = await saveSurvey(db, c.req.param("id"), baseVersion, survey);
    await emit("sketch", saved.id, "sketch.changed", c.var.session.user);
    return c.json(saved);
  });
  // Floor plan under the sketch: like a cover, the browser asks for a signed
  // upload form and sends the image straight to storage (a PDF page is turned
  // into an image in the browser first); the key is then saved in the sketch.
  app.post("/rooms/:id/plan/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `plans/${c.var.access.projectId}/${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_PLAN_BYTES, ...(await media.uploadForm(key, contentType, MAX_PLAN_BYTES)) });
  });
  // A short-lived link to the plan this sketch shows. Only a plan the saved
  // sketch names is signed; copies of a room keep pointing at the same file.
  app.get("/rooms/:id/plan", async (c) => {
    const key = (await getRoom(db, c.req.param("id"))).survey.sketch.background?.key;
    if (!key || !key.startsWith("plans/") || key.includes("..")) throw new NotFoundError("This sketch has no floor plan");
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    return c.json({ url: await media.readUrl(key) });
  });
  // Pictures dropped on a sketch or a flowmap: uploaded like a plan, under
  // images/<project>/, and read back only while the saved design names them.
  const imageUpload = async (c: Context<Env>) => {
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]) }));
    const key = `images/${c.var.access.projectId}/${randomUUID()}.${IMAGE_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_CANVAS_IMAGE_BYTES, ...(await media.uploadForm(key, contentType, MAX_CANVAS_IMAGE_BYTES)) });
  };
  const imageLink = async (c: Context<Env>, design: RoomDesign) => {
    const key = c.req.query("key") ?? "";
    if (!key.startsWith("images/") || key.includes("..") || !designImageKeys(design).has(key)) throw new NotFoundError("No such picture");
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    return c.json({ url: await media.readUrl(key) });
  };
  app.post("/rooms/:id/images/upload", imageUpload);
  app.post("/options/:id/images/upload", imageUpload);
  app.get("/rooms/:id/image", async (c) => imageLink(c, (await getRoom(db, c.req.param("id"))).survey));
  app.get("/options/:id/image", async (c) => imageLink(c, (await getOption(db, c.req.param("id"))).design));
  // An older version can show pictures the flowmap no longer has.
  app.get("/options/:id/versions/:versionId/image", async (c) => imageLink(c, (await getFlowmapVersion(db, c.req.param("id"), c.req.param("versionId"))).design));
  // Photos, videos and voice notes from Rigg Survey: the phone asks for a signed
  // form per file and uploads it straight to storage under survey-media/<project>/,
  // then saves the key in the survey. Anyone who can open the project can read
  // its survey media (the Site panel shows old sketch versions too); a copied
  // project reads the files its own designs name.
  app.post("/rooms/:id/media/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    const { kind, contentType } = await body(c, z.object({ kind: MediaKind, contentType: z.string().max(100) }));
    if (!isSurveyMediaType(kind, contentType)) throw new HTTPException(400, { message: `That kind of ${kind} file can't be uploaded.` });
    const key = `${SURVEY_MEDIA_PREFIX}${c.var.access.projectId}/${c.req.param("id")}/${randomUUID()}.${SURVEY_MEDIA_TYPES[kind][contentType]}`;
    const maxBytes = SURVEY_MEDIA_MAX_BYTES[kind];
    return c.json({ key, maxBytes, ...(await media.uploadForm(key, contentType, maxBytes)) });
  });
  const surveyMediaLink = async (c: Context<Env>, named: () => Promise<RoomDesign[]>) => {
    const key = c.req.query("key") ?? "";
    if (!key.startsWith(SURVEY_MEDIA_PREFIX) || key.includes("..")) throw new NotFoundError("No such file");
    const ours = key.startsWith(`${SURVEY_MEDIA_PREFIX}${c.var.access.projectId}/`);
    if (!ours && !(await named()).some((d) => surveyMediaKeys(d).has(key))) throw new NotFoundError("No such file");
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    return c.json({ url: await media.readUrl(key) });
  };
  app.get("/rooms/:id/media", async (c) => surveyMediaLink(c, async () => [(await getRoom(db, c.req.param("id"))).survey]));
  app.get("/options/:id/media", async (c) =>
    surveyMediaLink(c, async () => {
      const option = await getOption(db, c.req.param("id"));
      return [option.design, (await getRoom(db, option.roomId)).survey];
    }),
  );
  app.post("/rooms/:id/survey/status", async (c) => {
    const { status } = await body(c, SurveyStatusInput);
    // Kept for Rigg Survey builds that still submit: a submit keeps the sketch as a version.
    const { versionCreated, ...row } = await setSurveyStatus(db, c.req.param("id"), status, c.var.session.user.name);
    if (versionCreated) await audit.item(c.var.session.user, "sketch", row.id, "sketch.version_created", { version: row.sketchRev });
    return c.json(row);
  });

  // Options: signal flow maps derived from the survey
  app.post("/rooms/:id/options", async (c) => {
    const { templateId, ...input } = await body(c, OptionInput);
    // The sketch as it is now is kept as a version, and the flowmap records it.
    const { user } = c.var.session;
    const roomId = c.req.param("id");
    const { versionCreated, ...row } = templateId
      ? await createOptionFromTemplate(db, { templateId, teamId: c.var.session.team.id, roomId, name: input.name, newId: (p) => (p === "opt" && input.id) || newId(p), by: user.name })
      : await createOption(db, { ...input, id: input.id ?? newId("opt"), roomId }, user.name);
    const room = await getRoom(db, row.roomId);
    if (versionCreated) await audit.item(user, "sketch", room.id, "sketch.version_created", { version: row.basedOnRev });
    await audit.item(user, "flowmap", row.id, "flowmap.created", { sketch: room.sketchName || "Sketch", version: row.basedOnRev, ...(templateId ? { fromTemplate: templateId } : {}) });
    return c.json(row, 201);
  });

  // People who can open this flowmap's project: who can be @mentioned in its comments.
  app.get("/options/:id/people", async (c) => c.json(await peopleWithAccess(db, c.var.access.projectId)));
  /** New comments on a flowmap: desktop notifications are stored, emails sent, as each person's settings allow. */
  const commentNotifications = async (c: Context<Env>, optionId: string, fileName: string, before: Comment[] | undefined, after: Comment[] | undefined) => {
    try {
      const { user } = c.var.session;
      const { emails, added } = await notifyNewComments(db, { projectId: c.var.access.projectId, optionId, fileName, before, after, actor: { id: user.id, name: user.name || user.email } });
      await pusher.notify(added);
      const why: Record<string, string> = { mention: "mentioned you in", reply: "replied in", comment: "commented on" };
      for (const e of emails)
        await send(
          linkEmail({
            to: e.to.email,
            name: e.to.name,
            subject: `${user.name || user.email} ${why[e.reason]} ${fileName}`,
            intro: `${user.name || user.email} ${why[e.reason]} ${fileName}: "${e.comment.text.slice(0, 400)}"`,
            button: "Open the flowmap",
            url: `${appUrl(c)}/options/${encodeURIComponent(optionId)}?comment=${encodeURIComponent(e.comment.parentId ?? e.comment.id)}`,
            outro: "Change which emails you get in Settings > Notifications.",
          }),
        );
    } catch (e) {
      // A comment is saved whether or not anyone could be told about it.
      console.error("notifications", e);
      reportError(e, { job: "notifications" });
    }
  };

  // Drawing packages (core drawingPackage.ts). What the sheets show is worked out here for the
  // page, for a saved version and for a client's page alike, so they always agree.
  const packageContentOf = async (projectId: string, doc: PackageDoc) => {
    const products = productLookup(await listProducts(db));
    const [tree, team, brand] = await Promise.all([getProjectTree(db, projectId, products), teamOfProject(db, projectId), teamBrandOfProject(db, projectId)]);
    const [settings, library] = team ? await Promise.all([getTeamSettings(db, team), listLibrary(db, team)]) : [];
    const ids = new Set(doc.parts.map((p) => p.optionId));
    const options = await Promise.all(tree.rooms.flatMap((r) => r.options.filter((o) => ids.has(o.id)).map((o) => getOption(db, o.id))));
    return packageContent({ doc, project: tree, companyName: brand.name, rooms: tree.rooms, options, lookup: products, pricing: tree.resolvedPricing, cableIdPattern: settings?.cableIdPattern, library });
  };
  // Short-lived links to the floor plans a package's sheets show. Only a plan the saved package
  // names is signed; packages in a copied project keep pointing at the same file.
  const planLinks = async (doc: PackageDoc): Promise<Record<string, string>> => {
    const keys = media ? packagePlanKeys(doc).filter((k) => k.startsWith("plans/") && !k.includes("..")) : [];
    return Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await media!.readUrl(k)] as const)));
  };
  const drawingsOut = async (c: Context<Env>, p: Awaited<ReturnType<typeof getDrawingPackage>>) => ({
    ...p,
    content: await packageContentOf(p.projectId, p.doc),
    plans: await planLinks(p.doc),
    logoUrl: await readLogo((await teamBrandOfProject(db, p.projectId)).logoKey),
    changedAt: (await packageChanged(db, p.id)).changedAt,
    access: accessOf(c),
  });
  const DrawingsInput = z.object({ name: z.string().trim().min(1).max(200).optional(), doc: PackageDoc.optional() });
  app.get("/projects/:id/drawing-packages", async (c) => c.json(await listDrawingPackages(db, c.req.param("id"))));
  app.post("/projects/:id/drawing-packages", async (c) => {
    const projectId = c.req.param("id");
    const input = await body(c, z.object({ name: DrawingsInput.shape.name, unit: LengthUnit.optional() }));
    const [tree, team, existing] = await Promise.all([getProjectTree(db, projectId, productLookup(await listProducts(db))), teamOfProject(db, projectId), listDrawingPackages(db, projectId)]);
    const flowmaps = defaultPackageFlowmaps(tree.rooms.map((r) => ({ flowmaps: r.options.map((o) => ({ id: o.id, approved: o.status === "approved", updatedAt: new Date(o.updatedAt).toISOString() })) })));
    const start = PackageDoc.parse({ paper: (team && (await getTeamSettings(db, team)).drawingPaper) || DEFAULT_SHEET_SIZE, unit: input.unit, parts: packageParts(flowmaps, newId) });
    const doc = withRoomOrder(withViewParts(withCeilingParts(withFloorParts(start, flowmaps, newId), newId), newId), tree.rooms.map((r) => r.options.map((o) => o.id)));
    const taken = existing.map((p) => p.name);
    const base = "Drawing package";
    const name = input.name ?? (taken.includes(base) ? nextName(base, [...taken, `${base} 1`]) : base);
    return c.json(await drawingsOut(c, await createDrawingPackage(db, { id: newId("dp"), projectId, name, doc, userId: c.var.session.user.id })), 201);
  });
  app.get("/drawing-packages/:id", async (c) => c.json(await drawingsOut(c, await getDrawingPackage(db, c.req.param("id")))));
  // Where devices go is the flowmap's, also once it is approved: a second site visit may measure it again.
  // Someone else may be editing the flowmap, so only the positions are put in, over what it holds by then.
  const savePlaces = async (c: Context<Env>, optionId: string, places: PlacesPatch) => {
    const { user } = c.var.session;
    for (let tries = 1; ; tries++) {
      const current = await getOption(db, optionId);
      const design = applyPlaces(current.design, places);
      if (sameJson(current.design, design)) return;
      try {
        const saved = await saveDesign(db, optionId, current.version, design, user.name || user.email);
        await autoKeepFlowmapVersion(db, current).catch((e) => (console.error("versions", e), reportError(e, { job: "versions" })));
        opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, null);
        await emit("flowmap", saved.id, "flowmap.changed", user);
        return;
      } catch (e) {
        if (!(e instanceof ConflictError) || tries >= 4) throw e;
      }
    }
  };
  app.patch("/drawing-packages/:id", async (c) => {
    const { places, ...input } = await body(c, DrawingsInput.extend({ places: z.record(z.string(), PlacesPatch).optional() }));
    const { projectId } = c.var.access;
    if (places) {
      const tree = await getProjectTree(db, projectId, productLookup(await listProducts(db)));
      const own = new Set(tree.rooms.flatMap((r) => r.options.map((o) => o.id)));
      // A flowmap deleted in the meantime has nothing left to move.
      for (const [optionId, patch] of Object.entries(places)) if (own.has(optionId)) await savePlaces(c, optionId, patch);
    }
    return c.json(await drawingsOut(c, await updateDrawingPackage(db, c.req.param("id"), input)));
  });
  // A floor plan goes straight from the browser to storage, then its key is saved in the package.
  app.post("/drawing-packages/:id/plan/upload", async (c) => {
    if (!media) throw new HTTPException(503, { message: "File uploads aren't available yet." });
    const { contentType } = await body(c, z.object({ contentType: z.enum(Object.keys(PACKAGE_PLAN_TYPES) as [PackagePlanType, ...PackagePlanType[]]) }));
    const key = `plans/${c.var.access.projectId}/${randomUUID()}.${PACKAGE_PLAN_TYPES[contentType]}`;
    return c.json({ key, maxBytes: MAX_PLAN_BYTES, ...(await media.uploadForm(key, contentType, MAX_PLAN_BYTES)) });
  });
  app.post("/drawing-packages/:id/duplicate", async (c) => {
    const src = await getDrawingPackage(db, c.req.param("id"));
    return c.json(await drawingsOut(c, await createDrawingPackage(db, { id: newId("dp"), projectId: src.projectId, name: `${src.name} copy`, doc: src.doc, userId: c.var.session.user.id })), 201);
  });
  app.delete("/drawing-packages/:id", async (c) => {
    await deleteDrawingPackage(db, c.var.access.projectId, c.req.param("id"));
    return c.json({ ok: true });
  });
  // Named versions, as a flowmap has them. The package itself is always the current one.
  app.post("/drawing-packages/:id/versions", async (c) => {
    const input = await body(c, VersionInput);
    const p = await getDrawingPackage(db, c.req.param("id"));
    if (!p.doc.parts.length) throw new HTTPException(422, { message: "Add drawings to the package before you save a version of it." });
    const { user } = c.var.session;
    const kept = await savePackageVersion(db, p.id, { ...input, id: newId("di"), by: user.name || user.email, content: await packageContentOf(p.projectId, p.doc), userId: user.id });
    await audit.item(user, "project", p.projectId, "project.drawings_version_saved", { packageId: p.id, package: p.name, rev: kept.rev, name: kept.name });
    return c.json(await drawingsOut(c, await getDrawingPackage(db, p.id)), 201);
  });
  app.get("/drawing-packages/:id/versions/:version", async (c) => {
    const version = await getPackageVersion(db, c.req.param("id"), c.req.param("version"));
    return c.json({ ...version, plans: await planLinks(version.content.doc) });
  });
  app.patch("/drawing-packages/:id/versions/:version", async (c) => {
    await labelPackageVersion(db, c.req.param("id"), c.req.param("version"), await body(c, VersionInput.pick({ name: true, description: true })));
    return c.json(await drawingsOut(c, await getDrawingPackage(db, c.req.param("id"))));
  });
  app.delete("/drawing-packages/:id/versions/:version", async (c) => {
    const p = await getDrawingPackage(db, c.req.param("id"));
    const gone = await deletePackageVersion(db, p.id, c.req.param("version"));
    await audit.item(c.var.session.user, "project", p.projectId, "project.drawings_version_removed", { packageId: p.id, package: p.name, rev: gone.rev, name: gone.name });
    return c.json(await drawingsOut(c, await getDrawingPackage(db, p.id)));
  });

  // Option design documents
  app.get("/options/:id", async (c) => {
    const option = await getOption(db, c.req.param("id"));
    if (option.deletedAt) throw new NotFoundError("This flowmap is in Recently Deleted. Restore it from there to open it.");
    // Cables are numbered with the pattern of the team that owns the project, whoever opens it.
    const settings = await getTeamSettings(db, c.var.access.teamId);
    return c.json({
      ...option,
      access: accessOf(c),
      advancedExport: await featureOpen(c.var.access.teamId, "advancedExport"),
      cableIdPattern: settings.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN,
      pricing: await projectPricing(db, c.var.access.projectId),
    });
  });
  app.put("/options/:id/design", async (c) => {
    const input = await body(c, SaveDesignInput);
    const { baseVersion, liveId } = input;
    const current = await getOption(db, c.req.param("id"));
    // An app from before products lived in the design drops them on save: keep the stored ones.
    let design = keepProducts(current.design, input.design);
    // Nor costs and install hours, which older apps drop when they parse a design.
    design = keepCosting(current.design, design);
    // On a plan without cost and margin, costs stay as stored: kept, but not added or changed.
    if (!(await featureOpen(c.var.access.teamId, "costMargin"))) design = freezeCosts(current.design, design);
    // Nor do they know a BOM's extra lines or the warnings a re-linked BOM left: keep those too.
    if (design.bom === undefined && current.design.bom) design = { ...design, bom: current.design.bom };
    if (design.bomExtras === undefined && current.design.bomExtras) design = { ...design, bomExtras: current.design.bomExtras };
    if (design.bomFlags === undefined && current.design.bomFlags) design = { ...design, bomFlags: current.design.bomFlags };
    if (design.bomNotes === undefined && current.design.bomNotes) design = { ...design, bomNotes: current.design.bomNotes };
    if (design.moreBoms === undefined && current.design.moreBoms) design = { ...design, moreBoms: current.design.moreBoms };
    if (!input.places) design = keepPlaces(current.design, design);
    if (!input.siteWork) design = keepSiteWork(current.design, design);
    if (!input.connectors) design = keepConnectors(current.design, design);
    if (!input.sizes) design = keepSizes(current.design, design);
    design = keepTiers(current.design, design);
    if (design.budgetLock === undefined && current.design.budgetLock) design = { ...design, budgetLock: current.design.budgetLock };
    if (design.revisions === undefined && current.design.revisions) design = { ...design, revisions: current.design.revisions };
    // Locked cable and device IDs stay as issued; IDs of deleted things are retired (core idLock.ts).
    design = keepLockedIds(current.design, design);
    // People who can view may add and answer comments, and change nothing else. A seat
    // that edits BOMs but not flowmaps (Finance) may change the BOM's own parts too.
    const { rights } = c.var.access;
    const base = c.var.baseRole ?? c.var.access.role;
    const flowmapRole = rights ? capRight(base, rights.flowmap) : c.var.access.role;
    const bomRole = rights ? capRight(base, rights.bom) : c.var.access.role;
    if (flowmapRole !== "edit") {
      const bomOnly = bomRole === "edit" ? { bom: undefined, bomExtras: undefined, bomFlags: undefined, bomNotes: undefined, moreBoms: undefined } : {};
      const strip = (d: unknown) => ({ ...(d as Record<string, unknown>), comments: undefined, ...bomOnly });
      if (!sameJson(strip(current.design), strip(design)))
        throw new ForbiddenError("You can view and comment on this flowmap but not edit it. Ask someone who can edit to give you edit access.");
    }
    const saved = await saveDesign(db, c.req.param("id"), baseVersion, design, c.var.session.user.name || c.var.session.user.email);
    // The save stands whether or not the version history could be kept up.
    await autoKeepFlowmapVersion(db, current).catch((e) => (console.error("versions", e), reportError(e, { job: "versions" })));
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, liveId ?? null);
    await emit("flowmap", saved.id, "flowmap.changed", c.var.session.user);
    await commentNotifications(c, saved.id, current.name, current.design.comments, saved.design.comments);
    return c.json(saved);
  });
  app.post("/options/:id/status", async (c) => {
    const { status } = await body(c, OptionStatusInput);
    const before = (await getOption(db, c.req.param("id"))).status;
    const saved = await setOptionStatus(db, c.req.param("id"), status);
    if (before !== status)
      await audit.item(
        c.var.session.user,
        "flowmap",
        saved.id,
        status === "approved" ? "flowmap.approved" : before === "approved" ? "flowmap.unapproved" : "flowmap.status_changed",
        { from: before, to: status },
      );
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status });
    return c.json(saved);
  });
  // The site behind a flowmap: the sketch version it was made from, and the
  // sketch as it is now when it has changed since.
  app.get("/options/:id/site", async (c) => {
    const option = await getOption(db, c.req.param("id"));
    const room = await getRoom(db, option.roomId);
    const base = option.basedOnRev ? await getSketchRevision(db, room.id, option.basedOnRev) : null;
    const latest = room.sketchRev ? await getSketchRevision(db, room.id, room.sketchRev) : null;
    const changed = base ? !sameJson(base.survey, room.survey) : false;
    return c.json({
      roomId: room.id,
      roomName: room.name,
      sketchName: room.sketchName,
      basedOnRev: option.basedOnRev,
      latestRev: room.sketchRev,
      base,
      latest,
      draft: base ? null : room.survey,
      changed,
      current: changed ? room.survey : null,
    });
  });
  app.post("/options/:id/reviewed", async (c) => {
    const { rev } = await body(c, ReviewedInput);
    const { user } = c.var.session;
    const { versionCreated, ...row } = await markOptionReviewed(db, c.req.param("id"), rev, user.name);
    if (versionCreated) await audit.item(user, "sketch", row.roomId, "sketch.version_created", { version: row.basedOnRev });
    return c.json(row);
  });
  // Library items used here that were edited since, for whoever can change the flowmap to review.
  app.get("/options/:id/library-updates", async (c) => {
    const { access, session } = c.var;
    // The library belongs to the team: someone from another team doesn't see into it.
    if (access.role !== "edit" || access.teamId !== session.team.id) return c.json([]);
    const updates = await listLibraryUpdates(db, c.req.param("id"));
    // Without cost and margin on the plan a flowmap's costs can't change, so there is nothing to ask.
    const costs = await featureOpen(access.teamId, "costMargin");
    return c.json(costs ? updates : updates.map((u) => ({ ...u, item: { ...u.item, unitCost: u.before.unitCost } })));
  });
  // Accepted (the change itself is saved with the design) or ignored: either way, not asked again.
  app.post("/options/:id/library-updates", async (c) => {
    const input = await body(c, z.object({ productId: z.string().min(1).max(100), attributes: z.array(z.enum(LIBRARY_ATTRIBUTES)).min(1), seen: Product }));
    if (c.var.access.teamId !== c.var.session.team.id) throw new NotFoundError("Catalog item not found");
    await reviewLibraryUpdate(db, c.req.param("id"), input.productId, input.attributes, input.seen);
    return c.json({ ok: true });
  });
  // Live editing: a one-use ticket to join this map's room over a WebSocket.
  // url null = connect to /api/live on the page's own host (local development).
  app.post("/options/:id/live", (c) => {
    if (!opts.live) return c.json({ ticket: null, url: null });
    const { user } = c.var.session;
    const ticket = opts.live.issueTicket({ id: user.id, name: user.name }, c.req.param("id"));
    return c.json({ ticket, url: opts.liveUrl ?? process.env.LIVE_URL ?? null });
  });

  // Client approval links (see the public /review routes above). Viewers can't make or withdraw them.
  // A flowmap's history, for anyone who can open it: what happened to it and to the sketch it was made from.
  app.get("/options/:id/history", async (c) => {
    const o = await getOption(db, c.req.param("id"));
    const t = await auditTarget(db, "flowmap", o.id);
    if (!t) return c.json({ events: [] });
    const { events } = await listAudit(db, t.teamId, { targetIds: [o.id, o.roomId], limit: 200 });
    // A flowmap's history shows its own sketch's versions, not other flowmaps made from it.
    return c.json({ events: events.filter((e) => e.target.id === o.id || e.action.startsWith("sketch.")) });
  });
  // Its version history (packages/db/src/versions.ts): anyone who can open the flowmap can look
  // through it; saving, naming, restoring and copying need edit access (the guard above).
  app.get("/options/:id/versions", async (c) => {
    const o = await getOption(db, c.req.param("id"));
    return c.json({ current: { at: o.editedAt ?? o.updatedAt, editedBy: o.editedBy }, versions: await listFlowmapVersions(db, o.id) });
  });
  app.get("/options/:id/versions/:versionId", async (c) => c.json(await getFlowmapVersion(db, c.req.param("id"), c.req.param("versionId"))));
  /** Save the flowmap as it is now to the version history, with a name. */
  app.post("/options/:id/versions", async (c) => {
    const label = await body(c, SaveVersionInput);
    const row = await keepFlowmapVersion(db, await getOption(db, c.req.param("id")), "saved", label);
    await audit.item(c.var.session.user, "flowmap", c.req.param("id"), "flowmap.version_named", { name: label.name });
    return c.json(row, 201);
  });
  app.patch("/options/:id/versions/:versionId", async (c) => {
    const label = await body(c, VersionLabelInput);
    const row = await labelFlowmapVersion(db, c.req.param("id"), c.req.param("versionId"), label);
    if (label.name) await audit.item(c.var.session.user, "flowmap", c.req.param("id"), "flowmap.version_named", { name: label.name });
    return c.json(row);
  });
  app.post("/options/:id/versions/:versionId/restore", async (c) => {
    const { liveId } = await body(c, RestoreVersionInput);
    const { user } = c.var.session;
    const { option: saved, version } = await restoreFlowmapVersion(db, c.req.param("id"), c.req.param("versionId"), user.name || user.email);
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, liveId ?? null);
    await audit.item(user, "flowmap", saved.id, "flowmap.version_restored", { name: version.name, versionAt: version.at.toISOString() });
    await emit("flowmap", saved.id, "flowmap.changed", user);
    return c.json(saved);
  });
  app.post("/options/:id/versions/:versionId/copy", async (c) => {
    const { name } = await body(c, CopyVersionInput);
    const { user } = c.var.session;
    const copy = await copyFlowmapVersion(db, c.req.param("id"), c.req.param("versionId"), newId("opt"), name, user.name || user.email);
    await audit.item(user, "flowmap", copy.id, "flowmap.created", { copyOf: c.req.param("id"), versionId: c.req.param("versionId") });
    return c.json(copy, 201);
  });
  app.get("/rooms/:id/history", async (c) => {
    const r = await getRoom(db, c.req.param("id"));
    const t = await auditTarget(db, "sketch", r.id);
    if (!t) return c.json({ events: [] });
    const { events } = await listAudit(db, t.teamId, { targetIds: [r.id], limit: 200 });
    return c.json({ events });
  });
  app.get("/options/:id/approval-links", async (c) => {
    const links = await listApprovalLinks(db, c.req.param("id"));
    // The token is what lets someone decide: only people who can edit get it.
    return c.json(c.var.access.role === "edit" ? links : links.map((l) => ({ ...l, token: "" })));
  });
  app.post("/options/:id/approval-links", async (c) => {
    const input = await body(c, ApprovalLinkInput);
    if (input.send && !input.clientEmail) throw new HTTPException(400, { message: "Enter the client's email to send them the link." });
    const { user } = c.var.session;
    const link = await createApprovalLink(db, {
      optionId: c.req.param("id"),
      createdBy: { id: user.id, name: user.name || user.email },
      clientName: input.clientName,
      clientEmail: input.clientEmail,
    });
    let sent = false;
    if (input.send && input.clientEmail && mailer) {
      const review = await getApprovalReview(db, link.token);
      const s = review!.snapshot;
      const from = s.team.name || user.name || "Your AV team";
      await send(
        linkEmail({
          to: input.clientEmail,
          name: input.clientName,
          subject: `${from}: please review ${s.flowmap.name} for ${s.project.name}`,
          intro: `${user.name || user.email} at ${from} has sent you the design for ${s.room.name} (${s.flowmap.name}, version ${link.version}) to review. You can look through it, download the proposal, and approve it or ask for changes. No account needed.${input.message ? `\n\n"${input.message}"` : ""}`,
          button: "Review the design",
          url: `${appUrl(c)}/review/${link.token}`,
          outro: "Only people with this link can open it. If you weren't expecting it, you can ignore this email.",
        }),
      );
      sent = true;
    }
    await audit.item(user, "flowmap", c.req.param("id"), "flowmap.approval_link_created", {
      version: link.version,
      linkId: link.id,
      ...(link.clientEmail ? { email: link.clientEmail } : {}),
      ...(sent ? { emailed: true } : {}),
    });
    return c.json({ ...link, sent }, 201);
  });
  app.delete("/options/:id/approval-links/:linkId", async (c) => {
    const link = await revokeApprovalLink(db, c.req.param("id"), c.req.param("linkId"));
    if (!link) throw new NotFoundError("No open link to withdraw.");
    await audit.item(c.var.session.user, "flowmap", c.req.param("id"), "flowmap.approval_link_revoked", { version: link.version, linkId: link.id });
    return c.json(link);
  });

  // Independent BOMs: project-level sheets (core BomSheetDoc), typed like a
  // spreadsheet, made from scratch or by unlinking a flowmap's BOM. A sheet
  // that came from a flowmap can be linked back to it (relink).
  const BomSheetInput = z.object({
    name: z.string().trim().min(1).max(200).optional(),
    doc: BomSheetDoc.optional(),
    sourceOptionId: z.string().max(64).nullable().optional(),
  });
  app.get("/projects/:id/bom-sheets", async (c) => c.json(await listBomSheets(db, c.req.param("id"))));
  app.post("/projects/:id/bom-sheets", async (c) => {
    const projectId = c.req.param("id");
    const input = await body(c, BomSheetInput);
    let sourceOptionId: string | null = null;
    if (input.sourceOptionId) {
      if ((await projectOfOption(db, input.sourceOptionId)) !== projectId) throw new NotFoundError("Flowmap not found");
      sourceOptionId = input.sourceOptionId;
    }
    const pricing = await projectPricing(db, projectId);
    const existing = await listBomSheets(db, projectId);
    const name = input.name ?? (existing.length ? `BOM ${existing.length + 1}` : "BOM");
    const doc = input.doc ?? emptyBomSheet(newId, pricing.currency);
    const b = await createBomSheet(db, { id: newId("bm"), projectId, name, doc, sourceOptionId, userId: c.var.session.user.id });
    if (sourceOptionId) await audit.item(c.var.session.user, "flowmap", sourceOptionId, "flowmap.bom_unlinked", { bomSheetId: b.id, name: b.name });
    return c.json(b, 201);
  });
  app.get("/bom-sheets/:id", async (c) => c.json({ ...(await getBomSheet(db, c.req.param("id"))), access: accessOf(c), pricing: await projectPricing(db, c.var.access.projectId) }));
  app.patch("/bom-sheets/:id", async (c) => {
    const input = await body(c, BomSheetInput.omit({ sourceOptionId: true }));
    let doc = input.doc;
    // On a plan without cost and margin, unit costs stay as stored.
    if (doc && !(await featureOpen(c.var.access.teamId, "costMargin"))) doc = freezeSheetCosts((await getBomSheet(db, c.req.param("id"))).doc, doc);
    return c.json(await updateBomSheet(db, c.req.param("id"), { name: input.name, doc }));
  });
  app.post("/bom-sheets/:id/duplicate", async (c) => {
    const src = await getBomSheet(db, c.req.param("id"));
    const b = await createBomSheet(db, { id: newId("bm"), projectId: src.projectId, name: `${src.name} copy`, doc: src.doc, sourceOptionId: src.sourceOptionId, userId: c.var.session.user.id });
    return c.json(b, 201);
  });
  app.delete("/bom-sheets/:id", async (c) => {
    await deleteBomSheet(db, c.var.access.projectId, c.req.param("id"));
    return c.json({ ok: true });
  });
  /**
   * Link a sheet to a flowmap: back to the one it was unlinked from, or for a
   * sheet with none, to `optionId` in the same project (core linkDiff). Each difference is
   * made on the map, kept as an extra line, flagged on the map, or dropped
   * (per `choices`, by RelinkRow id; core defaults for the rest). The sheet
   * is then deleted, and proposals that showed it show the flowmap's BOM.
   */
  const RelinkInput = z.object({ optionId: z.string().max(64).optional(), choices: z.record(z.string(), z.enum(["map", "extra", "flag", "drop"])).default({}) });
  app.post("/bom-sheets/:id/relink", async (c) => {
    const { choices, optionId } = await body(c, RelinkInput);
    const sheet = await getBomSheet(db, c.req.param("id"));
    const projectId = c.var.access.projectId;
    const targetId = optionId ?? sheet.sourceOptionId;
    if (!targetId) throw new HTTPException(409, { message: "Choose a flowmap to link this BOM to." });
    if ((await projectOfOption(db, targetId)) !== projectId) throw new NotFoundError("Flowmap not found");
    const [option, catalog, pricing] = await Promise.all([getOption(db, targetId), listProducts(db), projectPricing(db, projectId)]);
    if (option.deletedAt) throw new HTTPException(409, { message: "The flowmap is in Recently Deleted. Restore it first." });
    if (option.status === "approved") throw new HTTPException(409, { message: "The flowmap is approved. Reopen it before linking the BOM." });
    // It comes back as a BOM of its own, beside any the flowmap already has.
    const added = addLinkedBom(option.design, sheet.name, newId("bom"));
    const design = bomView(added.design, added.id);
    const mapBom = generateBom(design, productLookup(catalog), pricing);
    const back = targetId === sheet.sourceOptionId;
    const { rows, notes } = back ? { rows: relinkDiff(sheet.doc, mapBom), notes: [] } : linkDiff(sheet.doc, mapBom);
    const relinked = applyRelink(notes.length ? setLineNotes(design, notes) : design, mapBom, rows, choices, newId);
    const next = putBomView(added.design, added.id, relinked);
    const saved = await saveDesign(db, option.id, option.version, next, c.var.session.user.name || c.var.session.user.email);
    await autoKeepFlowmapVersion(db, option).catch((e) => (console.error("versions", e), reportError(e, { job: "versions" })));
    opts.live?.broadcast(saved.id, { version: saved.version, design: saved.design, status: saved.status }, null);
    // Proposals that showed this sheet show the flowmap's BOM from now on.
    for (const p of await listProposals(db, projectId)) {
      const full = await getProposal(db, p.id);
      const raw = full.doc as unknown as { blocks: { id: string; kind: string; sheetId?: string }[] };
      if (!raw.blocks.some((b) => b.kind === "bomSheet" && b.sheetId === sheet.id)) continue;
      const blocks = raw.blocks.map((b) => (b.kind === "bomSheet" && b.sheetId === sheet.id ? { id: b.id, kind: "bom", optionId: option.id, ...(added.id ? { bomId: added.id } : {}) } : b));
      await updateProposal(db, p.id, { doc: ProposalDoc.parse({ ...full.doc, blocks }) });
    }
    await deleteBomSheet(db, projectId, sheet.id);
    await audit.item(c.var.session.user, "flowmap", option.id, "flowmap.bom_relinked", { bomSheetId: sheet.id, name: sheet.name, differences: rows.length });
    await emit("flowmap", saved.id, "flowmap.changed", c.var.session.user);
    return c.json({ optionId: option.id, bomId: added.id, option: saved, differences: rows.length });
  });

  // Derived views
  app.get("/options/:id/bom", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    const bomId = c.req.query("bom");
    if (bomId && !option.design.moreBoms?.some((b) => b.id === bomId)) throw new NotFoundError("BOM not found");
    const bom = generateBom(bomView(option.design, bomId), productLookup(catalog), await projectPricing(db, c.var.access.projectId));
    if (c.req.query("format") === "csv") {
      c.header("Content-Type", "text/csv; charset=utf-8");
      c.header("Content-Disposition", `attachment; filename="bom-${option.id}.csv"`);
      await audit.item(c.var.session.user, "flowmap", option.id, "flowmap.exported", { format: "csv", what: "bom" });
      return c.body(bomToCsv(bom));
    }
    return c.json(bom);
  });
  app.get("/options/:id/issues", async (c) => {
    const [option, catalog] = await Promise.all([getOption(db, c.req.param("id")), listProducts(db)]);
    return c.json(validateDesign(option.design, productLookup(catalog)));
  });

  return Object.assign(app, { accounting: books });
}
