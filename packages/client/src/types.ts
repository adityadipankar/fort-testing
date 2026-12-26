import type { NotificationPrefs, NotificationReason, PaidFeature } from "@signal/core";
import type { BillTo, BillingSchedule, CompanyDetails, InvoiceKindId, InvoiceLine, InvoiceSettings, InvoiceState, InvoiceStatus, PaymentTermsId, StageSplit } from "@signal/core";
import type { Money, OptionStatus, Pricing, Product, ProjectPricing, RoomDesign, ProjectStage, RoomType, SeatKind, TrackStep, SeatRights, SurveyStatus, TaxRate, TeamPricing } from "@signal/core";

/** Shapes of the API's JSON responses (dates arrive as ISO strings). */

export interface Project {
  id: string;
  name: string;
  client: string;
  site: string;
  description: string;
  /** The project's own currency and tax picks; missing fields follow the team. */
  pricing?: ProjectPricing;
  createdAt: string;
  updatedAt: string;
}

/** The picture on a project card: its latest flowmap, else its latest survey. */
export type ProjectCover =
  | { kind: "flow"; optionId: string; version: number; roomName: string; roomCode: string; optionName: string }
  | { kind: "survey"; roomId: string; stamp: string; roomName: string; roomCode: string };

/** A project as listed: with counts, its last edit and its cover. */
export type ProjectRole = "view" | "edit";
export type GeneralAccess = "invited" | "team" | "link";

/** What you may do with a project (and its rooms and flowmaps). */
export interface Access {
  role: ProjectRole;
  /** May change who has access (anyone who can edit). */
  canShare: boolean;
  /** A team member's seat type rights, which `role` is already capped by for this file. Absent for owners, admins and people outside the team. */
  rights?: SeatRights;
}

/** One person in a project's Share dialog. */
export interface ShareMember {
  /** Their account, once they have joined. Older servers leave out the id and picture. */
  id?: string | null;
  avatar?: string | null;
  email: string;
  name: string;
  /** Has a RiggStudio account with this email, confirmed. */
  joined: boolean;
  role: ProjectRole;
  inTeam: boolean;
}

/** Who has access to a project, and how. */
export interface ProjectSharing {
  projectId: string;
  projectName: string;
  teamName: string;
  /** False when the team's admins turned off "Anyone with the link" (Team > Security). Older servers leave it out. */
  linkSharing?: boolean;
  /** invited: only invited people; team: anyone in the team; link: also anyone signed in with the link. */
  generalAccess: GeneralAccess;
  generalRole: ProjectRole;
  members: ShareMember[];
  /** The team's owners and admins: they can always edit. */
  admins: { id?: string; email: string; name: string; avatar?: string | null }[];
  /** Who owns the project; absent from older servers, null for an old project nobody owns. */
  owner?: { id: string; email: string; name: string; avatar?: string | null } | null;
  canShare: boolean;
}

/** One project in the Team page's admin list: every project in the team, with its owner. */
export interface TeamProject {
  id: string;
  name: string;
  client: string;
  owner: { id: string; name: string; email: string } | null;
  generalAccess: GeneralAccess;
  generalRole: ProjectRole;
  invitedCount: number;
  createdAt: string;
  updatedAt: string;
  /** In the Trash since then. */
  deletedAt: string | null;
}

export type AuditCategory = "created" | "shared" | "approved" | "deleted" | "exported" | "team" | "other";

/** One line of the team's audit log. */
export interface AuditEvent {
  id: string;
  at: string;
  actor: { id: string | null; name: string; email: string; avatar?: string | null };
  /** e.g. "project.created", "flowmap.approved", "team.member_removed". */
  action: string;
  category: AuditCategory;
  target: { kind: string; id: string; name: string };
  project: { id: string; name: string } | null;
  details: Record<string, unknown>;
}

export interface AuditFilter {
  category?: AuditCategory;
  actorId?: string;
  projectId?: string;
  before?: string;
  limit?: number;
}

export interface ProjectSummary extends Project {
  /** Your access; absent in data cached by older clients. */
  access?: Access;
  roomCount: number;
  optionCount: number;
  editedAt: string;
  cover: ProjectCover | null;
  /** An uploaded cover image (a link valid for about an hour); shown instead of `cover`. */
  coverImageUrl: string | null;
}

/** A survey or flowmap on the dashboard, with what this person last did with it. */
export interface MyFile {
  kind: "survey" | "option";
  /** Room id for a survey, option id for a flowmap. */
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  roomId: string;
  roomName: string;
  roomCode: string;
  version: number;
  status: SurveyStatus | OptionStatus;
  editedAt: string;
  openedAt: string | null;
  starred: boolean;
}

/** The signed-in person's Recent and Favorites in the current team. */
export interface MyFiles {
  recent: MyFile[];
  favorites: MyFile[];
  starredProjects: string[];
}

export type SearchKind = "project" | "survey" | "flowmap" | "object";

/** One dashboard search match (see packages/db/src/search.ts). */
export interface SearchHit {
  kind: SearchKind;
  key: string;
  /** Project id, room id (survey), option id (flowmap), or the object's own id. */
  id: string;
  title: string;
  detail: string;
  objectKind?: "device" | "area" | "rack";
  objectType?: string;
  source?: "survey" | "flowmap";
  projectId: string;
  projectName: string;
  roomId?: string;
  roomName?: string;
  roomCode?: string;
  optionId?: string;
  optionName?: string;
  editedAt: string;
  score: number;
}

export interface SearchResults {
  query: string;
  total: number;
  counts: Record<SearchKind, number>;
  hits: SearchHit[];
}

/** Things a person can star or that show in Recent. "survey" is keyed by room id. */
export type ItemKind = "project" | "survey" | "option";

/** Something in the team's Trash, deleted for good at purgeAt. */
export interface TrashItem {
  kind: ItemKind;
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  roomName: string | null;
  /** For a sketch: how many flowmaps went with its room. */
  flowmapCount: number;
  deletedAt: string;
  purgeAt: string;
}

export interface RoomMeta {
  id: string;
  projectId: string;
  name: string;
  code: string;
  /** What kind of place it is ("room", "stage", "venue"…); missing from older servers, read as "room". */
  type?: RoomType;
  /** The sketch's name, e.g. "FHR Sketch 01". */
  sketchName: string;
  description: string;
  surveyVersion: number;
  surveyStatus: SurveyStatus;
  surveyedBy: string;
  assignedTo: string;
  surveySubmittedAt: string | null;
  /** The latest submitted sketch version (v1, v2…); 0 while it was never submitted. */
  sketchRev: number;
  createdAt: string;
  updatedAt: string;
}

/** A submitted sketch version, frozen as it was submitted. */
export interface SketchRevision {
  rev: number;
  survey: RoomDesign;
  submittedBy: string;
  submittedAt: string;
}

/**
 * The site a flowmap was designed from: the sketch version it is based on,
 * and the latest one if the survey has changed since.
 */
export interface OptionSite {
  roomId: string;
  roomName: string;
  sketchName: string;
  basedOnRev: number | null;
  latestRev: number;
  base: SketchRevision | null;
  latest: SketchRevision | null;
  /** The sketch as it is now, for a flowmap made before sketch versions were kept. */
  draft: RoomDesign | null;
  /** Whether the sketch has changed since the version this flowmap is based on. */
  changed: boolean;
  /** The sketch as it is now, when it has changed. */
  current: RoomDesign | null;
}

export interface Room extends RoomMeta {
  /** Your access to its project, sent by the server. */
  access?: Access;
  /** Whether the project's team may export to CAD, Visio, HTML and XML. Missing from older servers (they don't limit it). */
  advancedExport?: boolean;
  survey: RoomDesign;
}

export interface OptionSummary {
  id: string;
  roomId: string;
  name: string;
  status: OptionStatus;
  version: number;
  objectCount: number;
  connectionCount: number;
  grandTotal: Money | null;
  /** The name of its linked BOM; null until someone creates one. */
  bomName: string | null;
  /** Its other linked BOMs. */
  moreBoms?: { id: string; name: string; grandTotal: Money | null }[];
  updatedAt: string;
  /** When the design was last saved, and by whom. Null or missing: not since it was made, or an older server. */
  editedAt?: string | null;
  editedBy?: string;
  /** The sketch version it was based on (null: started from a sketch never submitted). */
  basedOnRev: number | null;
}

export interface Option extends Omit<OptionSummary, "objectCount" | "connectionCount" | "grandTotal"> {
  /** Your access to its project, sent by the server. */
  access?: Access;
  /** Whether the project's team may export to CAD, Visio, HTML and XML. Missing from older servers (they don't limit it). */
  advancedExport?: boolean;
  design: RoomDesign;
  /** How new cables on this flowmap are numbered: the owning team's pattern, e.g. "C-###". */
  cableIdPattern?: string;
  /** The currency and taxes of its project's BOMs. Missing from older servers. */
  pricing?: Pricing;
}

/** A budget proposal made from a sketch: its flowmap, and the budget tiers it can show. */
export interface QuickProposal {
  option: Option;
  proposalId: string;
  /** The flowmap is good enough to draw for the client. */
  drawn: boolean;
  tiers: { id: string; name: string; description?: string; total: Money | null }[];
}

export interface RoomSummary extends RoomMeta {
  areaCount: number;
  objectCount: number;
  options: OptionSummary[];
}

export interface ProjectTree extends Project {
  /** Your access to its project, sent by the server. */
  access?: Access;
  /** The currency and taxes its BOMs use, filled in from the team. Missing from older servers. */
  resolvedPricing?: Pricing;
  rooms: RoomSummary[];
}

/** A room's sketch and flowmaps, saved by the team to start new rooms from. */
export interface RoomTemplate {
  id: string;
  name: string;
  description: string;
  areaCount: number;
  objectCount: number;
  /** The flowmaps a new room gets, in order. */
  flowmaps: string[];
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

/** A saved proposal as the gallery lists it. */
export interface ProposalSummary {
  id: string;
  projectId: string;
  name: string;
  paper: string;
  orientation: string;
  blockCount: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

/** A version of a drawing package someone named, without the drawings it kept. */
export type PackageVersionSummary = import("@signal/core").PackageVersionInfo & { id: string; createdAt: string };

/** A drawing package as the gallery lists it. */
export interface DrawingPackageSummary {
  id: string;
  projectId: string;
  name: string;
  paper: string;
  /** The newest version; null while none has been named. */
  latestVersion: PackageVersionSummary | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

/** A drawing package to edit: its document, what its sheets are drawn from now, and every version, oldest first. */
export interface DrawingPackage extends DrawingPackageSummary {
  doc: import("@signal/core").PackageDoc;
  content: import("@signal/core").PackageContent;
  versions: PackageVersionSummary[];
  /** When its sheets last changed: here, or on a flowmap they show. */
  changedAt: string;
  /** Links to its floor plans, by key; each works for about an hour. Older servers leave it out. */
  plans?: Record<string, string>;
  logoUrl: string | null;
  access?: { role: ProjectRole; canShare: boolean };
}

/** A version with everything its sheets showed. */
export type PackageVersion = PackageVersionSummary & { content: import("@signal/core").PackageContent; plans?: Record<string, string> };

/** Someone outside the team a drawing package is shared with. */
export interface PackageShare {
  id: string;
  email: string;
  /** Once they have signed in. */
  name: string;
  createdAt: string;
  lastOpenedAt: string | null;
}
export interface PackageShares {
  shares: PackageShare[];
  /** Whether this server can send the invitations. */
  canEmail: boolean;
}

/** A package's comments, and whether its sheets have changed since: `stamp` moves when they have. */
export interface PackageCommentState {
  comments: import("@signal/core").PackageComment[];
  changedAt: string;
  stamp: string;
}

/** A sheet as a client gets it, already drawn. */
export interface SharedSheet {
  blockId: string | null;
  kind: string;
  number: string;
  title: string;
  room: string;
  label: string;
  html: string;
  waiting?: boolean;
}
/** A drawing package on its shared page. "none": they have to sign in first. "team": they open the package itself. */
export type SharedPackage = { access: "none" } | { access: "team" } | SharedPackageView;
export interface SharedPackageView extends PackageCommentState {
  access: "client";
  me: { id: string; /** Empty until they have said it. */ name: string; email: string; /** Signed in from an email, without a Rigg account. */ guest: boolean };
  /** Who they can mention. */
  people: Person[];
  name: string;
  project: string;
  company: string;
  head: string;
  pages: SharedSheet[];
  widthMm: number;
  heightMm: number;
}

/** A proposal to edit: its document, signed links for its images, and the viewer's access. */
export interface Proposal extends ProposalSummary {
  doc: import("@signal/core").ProposalDoc;
  images: Record<string, string>;
  /** The project's team is on the free plan: pages carry a "Made with Rigg" footer. Older servers leave it out. */
  madeWith?: boolean;
  /** A signed link to the owning team's logo, for the acceptance page. */
  logoUrl?: string | null;
  /** The owning team and its company details: the website is on the cover and the acceptance page. */
  company?: { teamId: string | null; name: string; details: CompanyDetails };
  /** The team's typeface for proposals, when it chose one. */
  font?: DocFontInfo | null;
  access?: { role: ProjectRole; canShare: boolean };
}

/** An independent BOM (a project-level sheet) as the gallery lists it. */
export interface BomSheetSummary {
  id: string;
  projectId: string;
  name: string;
  /** The flowmap it was unlinked from, so it can be linked back; null when made from scratch. */
  sourceOptionId: string | null;
  lineCount: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

/** An independent BOM to edit, with the project's currency and taxes and the viewer's access. */
export interface BomSheet extends BomSheetSummary {
  doc: import("@signal/core").BomSheetDoc;
  pricing?: import("@signal/core").Pricing;
  access?: { role: ProjectRole; canShare: boolean };
}

export type TeamRole = "owner" | "admin" | "member";
/** Editor seats (paid) change designs; viewer seats (free) open and comment. Owners and admins always have an editor seat. */
export type TeamSeat = "editor" | "viewer";

export interface Session {
  user: { id: string; email: string; name: string; /** False until they open the link in the sign-up email (or sign in with Google). */ emailVerified?: boolean;
    /** False until they answer (or skip) the questions shown after sign-up. Older servers leave it out. */
    onboarded?: boolean;
    /** Guided tours already shown to them. Older servers leave it out (then no tour opens by itself). */
    toursSeen?: import("@signal/core").SeenId[];
    /** Changes with the profile picture; null or absent = initials. A built-in one is `preset:<id>` (core defaultAvatarOf); others are shown from /users/:id/avatar. */
    avatar?: string | null;
    /** False for accounts that sign in with Google or Apple only. */
    hasPassword?: boolean };
  team: { id: string; name: string };
  role: TeamRole;
  /** This person's seat in the current team. Older servers leave it out (= editor). */
  seat?: TeamSeat;
  /** What they may do with each kind of file in this team (seat type). Older servers leave it out (= follow the seat). */
  rights?: SeatRights;
  teams: { id: string; name: string; role: TeamRole }[];
  expiresAt: string;
  /** RiggStudio staff (the server's ADMIN_EMAILS): may open the admin dashboard. */
  staff?: boolean;
}

export interface Invite {
  id: string;
  teamId: string;
  role: TeamRole;
  /** The seat it gives. Older servers leave it out (= editor). */
  seat?: TeamSeat;
  email: string;
  expiresAt: string;
  createdAt: string;
}

export interface TeamInfo {
  team: { id: string; name: string };
  role: TeamRole;
  members: {
    id: string;
    email: string;
    name: string;
    avatar?: string | null;
    role: TeamRole;
    seat?: TeamSeat;
    /** When a viewer asked for an editor seat (null = no open request). */
    seatRequestedAt?: string | null;
    joinedAt: string;
    /** Last time they used RiggStudio (owners and admins only; null = not since signing out everywhere). */
    lastActiveAt?: string | null;
    /** Their seat type's rights per kind of file (owners and admins: all edit). Older servers leave it out. */
    rights?: SeatRights;
    seatType?: SeatKind;
  }[];
  invites: Invite[];
  settings: TeamSettings;
  /** A signed link to the team's logo, or null. */
  logoUrl: string | null;
}

/** A page of the Rigg catalog: product facts shared by teams, no prices. */
export interface CatalogResults {
  items: import("@signal/core").CatalogProduct[];
  total: number;
}

/** Whether the team shares its product facts with the Rigg catalog, for its owners and admins. */
export interface CatalogSharingInfo {
  /** False while the Rigg catalog is switched off on this server. */
  available: boolean;
  /** When it was turned on, by whom (user id) and the wording agreed to; null = off. */
  sharing: { since: string; by: string; terms: string } | null;
  items: number;
  /** Library items that would be, or are, shared. */
  shareable: number;
  privateIds: string[];
  /** Exactly what one of the team's own items shares. */
  example: import("@signal/core").CatalogFacts | null;
}

/** Team-wide preferences. Missing fields use the app's defaults. */
export interface TeamSettings extends TeamPricing {
  /** How new cables are numbered, `#` = the number: "C-###" gives C-001, C-002… */
  cableIdPattern?: string;
  /** Printed beside the logo on proposals and invoices. */
  company?: CompanyDetails;
  invoicing?: InvoiceSettings;
  /** Family of an uploaded team font used on proposals and invoices; unset = Merriweather Sans. */
  documentFont?: string;
  /** The header and footer new proposals start with; unset, the app's own. */
  proposalHeader?: import("@signal/core").PageHeader;
  proposalFooter?: import("@signal/core").PageFooter;
  /** The sheet size new drawing packages start with; unset, A3. */
  drawingPaper?: import("@signal/core").SheetSize;
  /** Only people with an email at one of these domains can join the team. Missing = anyone with an invite. */
  allowedDomains?: string[];
  /** false: "Anyone with the link" is turned off for the team's projects. Missing = allowed. */
  linkSharing?: boolean;
}

/** A project on the team admin's Overview: where it is and what it's worth. */
export interface OverviewProject {
  id: string;
  name: string;
  client: string;
  ownerName: string;
  /** The furthest step it has reached. */
  stage: ProjectStage;
  /** When each step was first reached (ISO); missing = not yet. */
  track: Partial<Record<TrackStep, string>>;
  /** Invoices sent, and whether they're all paid in full. */
  invoices: number;
  paid: boolean;
  /** A flowmap approval link is waiting on the client. */
  awaitingApproval: boolean;
  rooms: number;
  flowmaps: number;
  /** BOM grand total in the team's currency, minor units (furthest-along flowmap per room); null with no priced BOM. */
  value: number | null;
  /** Some flowmaps' totals couldn't be converted to the team's currency (no exchange rate). */
  valuePartial: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A client approval link, for the Overview and reports. */
export interface OverviewApproval {
  id: string;
  projectId: string;
  projectName: string;
  flowmapName: string;
  version: number;
  clientName: string;
  sentBy: string;
  sentAt: string;
  decision: ApprovalDecision | null;
  decidedName: string;
  decidedAt: string | null;
  revoked: boolean;
  /** Undecided, but the flowmap changed since the link was made. */
  superseded: boolean;
}

/** Everything a team owner or admin sees on the Overview (GET /team/overview). */
export interface TeamOverview {
  generatedAt: string;
  currency: string;
  projects: OverviewProject[];
  /** Projects in the Trash (left out of `projects`). */
  trashed: number;
  approvals: OverviewApproval[];
  /** Projects with no owner (their owner's account was deleted). */
  unowned: { id: string; name: string }[];
  /** Link-shared projects: how many, so Security can say what turning links off changes. */
  linkShared: number;
}

/** The team's typeface on proposals and invoices: its files, by id (read from /team/fonts/:id/file) or inlined. */
export interface DocFontInfo {
  family: string;
  faces: { id: string; weight: number; style: "normal" | "italic"; format: "woff2" | "woff" | "ttf" | "otf"; url?: string }[];
}

export type { Product };

export type PlanId = "free" | "pro" | "team";
export type BillingInterval = "month" | "year";

/** The current team's plan, usage and (for owners and admins) what Paddle checkout needs. */
export interface BillingInfo {
  /** False when the server has no Paddle setup: no limits, nothing to buy. */
  enabled: boolean;
  plan: PlanId;
  /** What the team gets now (Free once a subscription is paused or canceled, Pro during the free trial). */
  effective: PlanId;
  /** End of the team's free trial (no card), or null if it never had one. */
  trialEndsAt: string | null;
  /** True while the free trial, not a subscription, gives the team its plan. */
  trialing: boolean;
  status: string | null;
  interval: BillingInterval | null;
  seats: number;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  /** When the subscription was canceled, once it has been. Older servers leave it out. */
  endedAt?: string | null;
  hasSubscription: boolean;
  /** proposalsThisMonth: new proposals started this calendar month (UTC). Older servers leave it out. */
  usage: { editors: number; projects: number; proposalsThisMonth?: number };
  /** null = no limit (also when the server doesn't enforce limits, e.g. Paddle sandbox). */
  limits: { editors: number | null; projects: number | null; proposalsPerMonth?: number | null };
  /** When this month's proposal allowance starts again. */
  proposalsResetAt?: string;
  /** Paid-only features the team can use now. Older servers leave it out (all open). */
  includes?: Record<PaidFeature, boolean>;
  /** Editor seats in use and the plan's limit (null = unlimited), shown even where limits aren't enforced. Older servers leave it out. */
  editorSeats?: { used: number; limit: number | null; viewers: number };
  /** The launch offer, when this team can have it: `percent` off its first year on a yearly plan. Older servers leave it out. */
  offer?: { percent: number; ends: string } | null;
  canManage: boolean;
  checkout: {
    environment: "sandbox" | "production";
    clientToken: string;
    prices: Record<"pro" | "team", Record<BillingInterval, string>>;
    quantity: number;
    customData: Record<string, string>;
    customer: { id: string } | { email: string };
  } | null;
}

/** A project's currency and taxes, with its team's side for choosing. */
export interface ProjectPricingInfo {
  project: ProjectPricing;
  team: { currency: string; exchangeRates: Record<string, number>; taxRates: TaxRate[] };
  resolved: Pricing;
}

// ------------------------------------------------- client approval links

/** open: waiting for the client; superseded: the flowmap changed since; revoked: the team withdrew it. */
export type ApprovalState = "open" | "approved" | "changes_requested" | "superseded" | "revoked";
export type ApprovalDecision = "approved" | "changes_requested";

/** A client approval link, as the team sees it. `token` is empty for people who can only view. */
export interface ApprovalLink {
  id: string;
  token: string;
  version: number;
  state: ApprovalState;
  clientName: string;
  clientEmail: string;
  createdByName: string;
  createdAt: string;
  decision: ApprovalDecision | null;
  decidedName: string;
  decidedEmail: string;
  decidedAt: string | null;
  comment: string;
}

/** The flowmap as it was when the link was made. */
export interface ApprovalSnapshot {
  team: { name: string };
  preparedBy: string;
  project: { name: string; client: string; site: string; description: string };
  room: { name: string; code: string; description: string; sketchRev: number; survey: RoomDesign };
  flowmap: { name: string; status: OptionStatus; version: number; design: RoomDesign };
  catalog: Product[];
  /** The currency and taxes the BOM was sent with; missing on older links. */
  pricing?: Pricing;
}

/** What a client sees at /review/<token>. */
export interface ApprovalReview {
  state: ApprovalState;
  version: number;
  snapshot: ApprovalSnapshot;
  decision: { decision: ApprovalDecision; name: string; at: string; comment: string } | null;
}

/** An AI agent this person connected with Sign in with Rigg. */
export interface ConnectedAgent {
  id: string;
  name: string;
  team: { id: string; name: string };
  connectedAt: string;
  lastUsedAt: string | null;
}

/** Who is asking on the Sign in with Rigg page. */
export interface AgentSignInRequest {
  name: string;
  /** Where the person goes back to. */
  host: string;
  /** An app on the person's own computer, whose name nobody has checked. */
  local: boolean;
  /** It also asks to add new flowmaps, not only to read. */
  write: boolean;
  /** Set when the request can't go ahead: send the person here, and the app explains. */
  redirect: string | null;
}

/** A team API key for the public read API. The key itself is shown once, when made. */
export interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export type WebhookDeliveryState = "pending" | "succeeded" | "failed";

export interface WebhookInfo {
  id: string;
  url: string;
  description: string;
  events: string[];
  active: boolean;
  createdAt: string;
  lastDelivery: { state: WebhookDeliveryState; status: number | null; at: string } | null;
}

export interface WebhookDelivery {
  id: string;
  event: string;
  state: WebhookDeliveryState;
  attempts: number;
  lastStatus: number | null;
  lastError: string;
  createdAt: string;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  payload: Record<string, unknown>;
}

// ---------------------------------------------------------------- staff admin

export type InsightRange = 7 | 30 | 90 | 365;
export interface InsightCount {
  value: string;
  label: string;
  count: number;
}
export interface InsightUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  verified: boolean;
  method: "google" | "password" | "both";
  onboarded: boolean;
  organization: string | null;
  teamSize: string | null;
  lastSeenAt: string | null;
  internal: boolean;
  team: { id: string; name: string; plan: PlanId; projects: number } | null;
}
export interface InsightSubscription {
  teamId: string;
  teamName: string;
  plan: PlanId;
  effective: PlanId;
  interval: "month" | "year" | null;
  status: string | null;
  seats: number;
  mrr: number;
  members: number;
  projects: number;
  owner: { name: string; email: string } | null;
  since: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  internal: boolean;
}
/** RiggStudio-wide numbers for staff: GET /admin/insights. */
export interface Insights {
  generatedAt: string;
  days: InsightRange;
  includeInternal: boolean;
  internalHidden: number;
  totals: {
    users: number;
    verified: number;
    onboarded: number;
    answered: number;
    teams: number;
    payingTeams: number;
    paidSeats: number;
    mrr: number;
    activeUsers7: number;
    activeUsers30: number;
    projects: number;
  };
  period: {
    signups: number;
    signupsPrev: number;
    newSubscriptions: number;
    newSubscriptionsPrev: number;
    cancellations: number;
    cancellationsPrev: number;
    projectsCreated: number;
    projectsCreatedPrev: number;
    activeUsers: number;
    signupsOnboarded: number;
    signupsVerified: number;
  };
  series: { date: string; signups: number; subscriptions: number; cancellations: number }[];
  plans: { plan: PlanId; interval: "month" | "year"; teams: number; seats: number; mrr: number }[];
  statuses: { status: string; teams: number }[];
  signupMethods: InsightCount[];
  onboarding: { organization: InsightCount[]; teamSize: InsightCount[]; explore: InsightCount[] };
  signups: InsightUser[];
  subscriptions: InsightSubscription[];
}

/** A proposal's client link as the team sees it (token and url empty for viewers). */
export interface ProposalClientLink {
  id: string;
  token: string;
  url: string;
  createdByName: string;
  createdAt: string;
  accepted: { name: string; email: string; at: string } | null;
}
export interface ProposalClientLinkStatus {
  link: ProposalClientLink | null;
  /** The latest acceptance by any of its links, withdrawn ones included. */
  accepted: { name: string; email: string; at: string; initials?: string; signature?: string } | null;
  /** Every signed acceptance, newest first: the first is what a change order compares with. Older servers leave it out. */
  acceptances?: ProposalAcceptanceRecord[];
  /** False when the team's plan has no online sign-off: the client can read the proposal but not accept it by the link. */
  signOff?: boolean;
  /** Flowmaps it shows whose BOM has unresolved differences from the map. Older servers leave it out. */
  bomWarnings?: { optionId: string; name: string; bomName: string; count: number }[];
}
/** A client's signed acceptance: who, what they accepted, from where and when. */
export interface ProposalAcceptanceRecord {
  id: string;
  linkId: string | null;
  name: string;
  initials: string;
  email: string;
  signature: string;
  /** The terms as they read them. */
  terms: string;
  /** The last valid day then (YYYY-MM-DD), or "". */
  validUntil: string;
  /** Empty for viewers. */
  ip: string;
  userAgent: string;
  /** SHA-256 of the proposal as drawn for them. */
  htmlHash: string;
  snapshot: import("@signal/core").PricedSnapshot;
  at: string;
}
/** What a client sees at /p/<token>: the proposal drawn as it prints. */
export interface ClientProposal {
  name: string;
  project: { name: string; client: string };
  company: string;
  html: string;
  pageCount: number;
  widthMm: number;
  heightMm: number;
  accepted: { name: string; at: string; initials: string } | null;
  /** Accepted, but the proposal changed since (a change order): it can be accepted again. */
  changedSinceAccepted: boolean;
  /** The last day it can be accepted (YYYY-MM-DD), or null. */
  validUntil: string | null;
  expired: boolean;
  /** The terms to accept, as safe HTML. */
  termsHtml: string;
  /** False when the team's plan has no online sign-off; older servers leave it out (true). */
  canAccept?: boolean;
}

/** A client's choice between budget tiers, as the team sees it. */
export interface ChoiceAnswer {
  id: string;
  name: string;
  email: string;
  note: string;
  /** What it changes from the drawing. */
  changes: import("@signal/core").ChoiceChange[];
  /** The total the client saw. */
  total: Money;
  state: "pending" | "replaced" | "approved" | "sent_back";
  /** The team's note when it was sent back. */
  reply: string;
  answeredByName: string;
  answeredAt: string | null;
  at: string;
  /** Empty for viewers. */
  ip: string;
}
/** A proposal's choice link, what came back, and what approving the waiting choice would do. */
export interface ProposalChoice {
  /** False when nothing in the proposal has a priced alternative. */
  available: boolean;
  /** `url` is empty for viewers. `outdated`: prices or alternatives changed since the client was sent them. */
  link: { id: string; url: string; createdByName: string; sentAt: string; outdated: boolean; expired: boolean } | null;
  /** Newest first. */
  answers: ChoiceAnswer[];
  /** The choice waiting for an answer, worked out on the flowmaps as they are now. Margin is for editors only. */
  review: {
    answerId: string;
    total: Money | null;
    margin?: Money;
    marginPercent?: number | null;
    /** Priced lines with no cost, which make the margin look better than it is. */
    uncosted?: number;
    /** Chosen items that are no longer on the flowmap. */
    missing: string[];
    issues: { flowmap: string; severity: "error" | "warning"; message: string }[];
    /** Approved flowmaps, which can't change until they're reopened. */
    locked: { optionId: string; name: string }[];
  } | null;
}
/** What a client sees at /c/<token>. */
export interface ClientChoice {
  name: string;
  project: { name: string; client: string };
  company: string;
  madeWith: boolean;
  offer: import("@signal/core").ChoiceOffer;
  revision: number;
  sentAt: string;
  validUntil: string | null;
  expired: boolean;
  /** The newest choice sent; `current` is false once the team has sent new prices since. */
  last: { name: string; at: string; picks: import("@signal/core").ChoicePicks; total: Money; state: ChoiceAnswer["state"]; reply: string; current: boolean } | null;
}

/** A font the team uploaded (Settings > Account > Team fonts). */
export interface TeamFont {
  id: string;
  family: string;
  weight: number;
  style: "normal" | "italic";
  format: "woff2" | "woff" | "ttf" | "otf";
  fileName: string;
  licenceNote: string;
  licenceConfirmedAt: string;
  licenceConfirmedBy: { id: string; name: string; email: string } | null;
}

/** One signed-in browser or app (Settings > Security). */
export interface SessionSummary {
  id: string;
  userAgent: string;
  ip: string;
  location: string;
  lastSeenAt: string;
  createdAt: string;
  current: boolean;
}

/** One inbox entry. */
export interface InboxItem {
  id: string;
  reason: NotificationReason;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  actorAvatar: string | null;
  projectId: string | null;
  optionId: string | null;
  /** The drawing package it is about. Older servers leave it out. */
  packageId?: string | null;
  commentId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

/** Someone who can open a project (to @mention). */
export interface Person {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

// ------------------------------------------------------------------ invoices

export interface InvoiceSummary {
  id: string;
  teamId: string;
  projectId: string;
  projectName: string;
  proposalId: string | null;
  acceptanceId: string | null;
  stageId: string | null;
  kind: InvoiceKindId;
  state: InvoiceState;
  status: InvoiceStatus;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  terms: PaymentTermsId;
  currency: string;
  subtotal: number;
  total: number;
  paid: number;
  billTo: BillTo;
  reference: string;
  createdByName: string;
  sentAt: string | null;
  voidedAt: string | null;
  exportedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Where it landed in QuickBooks / Xero (connected teams; older servers send none). */
  accounting?: InvoiceSync[];
}

export interface InvoicePayment {
  id: string;
  amount: number;
  date: string;
  method: string;
  reference: string;
  note: string;
  recordedByName: string;
  createdAt: string;
}

/** What the invoice page and PDF draw around the invoice itself. */
export interface InvoicePrint {
  company: { name: string; logo?: string; details: CompanyDetails };
  project: { name: string; site: string };
  terms: string;
  paymentInstructions: string;
  footer: string;
  madeWith: boolean;
  font?: DocFontInfo | null;
}

export interface Invoice extends InvoiceSummary {
  lines: InvoiceLine[];
  taxes: { name: string; percent: number; amount: number }[];
  notes: string;
  /** The client link's secret (editors only), null until sent. */
  token: string | null;
  url: string;
  /** Whether this person can change it (edit access to its project). */
  canEdit: boolean;
  payments: InvoicePayment[];
  print?: InvoicePrint;
  emailed?: boolean;
  overpaid?: boolean;
}

/** What a new invoice's lines can come from: the project's flowmaps (and their linked BOMs) and standalone BOMs. */
export interface InvoiceSources {
  flowmaps: { id: string; name: string; room: string; bomName: string | null; moreBoms?: { id: string; name: string; grandTotal: Money | null }[]; total: Money | null }[];
  sheets: { id: string; name: string; lineCount: number; total: Money | null }[];
}
export type InvoiceSourceKind = "flowmap" | "bom" | "sheet";

export interface InvoiceList {
  invoices: InvoiceSummary[];
  pricing: Pricing;
  plan: PlanId;
  /** Whether plan limits are enforced on this server. */
  enforced: boolean;
}

/** An invoice by its client link (no account). */
export interface ClientInvoice extends Omit<Invoice, "token" | "url" | "canEdit" | "createdByName" | "payments" | "print"> {
  payments: { amount: number; date: string }[];
  print: InvoicePrint;
}

export interface ProposalBilling {
  proposalId: string;
  accepted: { id: string; at: string; name: string; currency: string; subtotal: number; taxes: { name: string; percent: number; amount: number }[]; total: number } | null;
  changeOrders: { id: string; index: number; at: string; delta: { subtotal: number; taxes: { name: string; percent: number; amount: number }[]; total: number } | null; invoiceId: string | null }[];
  schedule: BillingSchedule;
  splits: StageSplit[];
  problem: { kind: "over" | "under"; by: number } | null;
  /** Stage id → its invoice id. */
  raised: Record<string, string>;
  invoices: InvoiceSummary[];
}

export type AccountingProvider = "quickbooks" | "xero";

/** Where an invoice landed in QuickBooks or Xero. */
export interface InvoiceSync {
  provider: AccountingProvider;
  label: string;
  state: "synced" | "failed";
  remoteNumber: string | null;
  /** Opens the invoice in QuickBooks / Xero. */
  url: string | null;
  error: string | null;
  /** The accounting app's total differs from Rigg's (usually tax worked out there). */
  totalDiffers: boolean;
  voided: boolean;
  payments: number;
  syncedAt: string | null;
}

export interface AccountingSettings {
  autoPush?: boolean;
  accountCode?: string;
  taxCode?: string;
  noTaxCode?: string;
  paymentAccount?: string;
  itemId?: string;
}

export interface AccountingConnection {
  tenantName: string;
  country: string | null;
  homeCurrency: string | null;
  sandbox: boolean;
  connectedByName: string;
  connectedAt: string;
  broken: boolean;
  settings: AccountingSettings & { autoPush: boolean };
}

export interface AccountingOverview {
  canManage: boolean;
  providers: { id: AccountingProvider; label: string; available: boolean; connection: AccountingConnection | null }[];
}

export interface AccountingOption {
  id: string;
  name: string;
  rate?: number;
}
export interface AccountingOptions {
  sales: AccountingOption[];
  taxes: AccountingOption[];
  payments: AccountingOption[];
}

export interface TeamInvoicing {
  invoicing: InvoiceSettings;
  company: CompanyDetails;
  nextNumber: number;
  nextPreview: string;
  plan: PlanId;
  enforced: boolean;
}

/** A kept version of a flowmap, as its version history lists it (no design). */
export interface FlowmapVersionInfo {
  id: string;
  optionId: string;
  version: number;
  /** "" for one kept automatically and not named. */
  name: string;
  description: string;
  /** Why it was kept: by itself, saved by someone, sent to the client, or just before a restore. */
  reason: "auto" | "saved" | "sent" | "before_restore";
  basedOnRev: number | null;
  /** Who last changed the design before it was kept ("" when not known). */
  editedBy: string;
  /** When the design was like this. */
  at: string;
  createdAt: string;
}
export interface FlowmapVersion extends FlowmapVersionInfo {
  design: RoomDesign;
}
