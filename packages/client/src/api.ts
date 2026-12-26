import type { FeedbackInput, NotificationPrefs, OnboardingAnswers, SeenId } from "@signal/core";
import type { Issue, OptionStatus, Pricing, ProjectPricing, RoomDesign, RoomType, SeatRights, SurveyStatus } from "@signal/core";
import type { LibraryAttribute, LibraryUpdate, PaidFeature } from "@signal/core";
import type { GeneralAccess, ProjectRole, ProjectSharing, Invite, ItemKind, TrashItem, MyFiles, FlowmapVersion, FlowmapVersionInfo, Option, OptionSite, SearchResults, Product, Project, ProjectSummary, ProjectTree, Room, Session, TeamInfo, TeamOverview, TeamRole, TeamSeat, TeamProject, AuditEvent, AuditFilter, TeamSettings, CatalogResults, CatalogSharingInfo, ProjectPricingInfo, ApprovalLink, ApprovalReview, ApprovalDecision, ProposalClientLinkStatus, ClientProposal, RoomTemplate, Proposal, ProposalSummary, DrawingPackage, DrawingPackageSummary, PackageVersion, PackageShares, PackageCommentState, SharedPackage, BomSheet, BomSheetSummary, ApiKeyInfo, ConnectedAgent, AgentSignInRequest, WebhookInfo, WebhookDelivery, BillingInfo, Insights, InsightRange, TeamFont, SessionSummary, InboxItem, Person, Invoice, InvoiceList, InvoiceSources, InvoiceSourceKind, ClientInvoice, ProposalBilling, TeamInvoicing, AccountingOverview, AccountingProvider, AccountingOptions, AccountingSettings, AccountingConnection, InvoiceSync, ProposalChoice, ClientChoice, QuickProposal } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
  }
}

/** A 402 from the API: what the plan doesn't allow, in words that name the limit and the upgrade. */
export interface PlanLimitInfo {
  error: string;
  limit: "editors" | "projects" | "proposals" | PaidFeature;
}

export interface ApiOptions {
  /** Session token for the Authorization header (mobile). Browsers use the session cookie instead. */
  token?: () => string | null | undefined;
  /** Called on any 401, e.g. to show the login screen. */
  onUnauthorized?: () => void;
  /** Ask for the token in the login response (mobile). */
  wantsToken?: boolean;
  /** Called when the team's plan doesn't allow something (402), e.g. to offer an upgrade. */
  onPlanLimit?: (info: PlanLimitInfo) => void;
  /** Called after every request that changes something (not GET), so a page can tell its own changes from other people's. */
  onWrite?: () => void;
}

function auditQuery(f: AuditFilter, format?: "csv") {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, format })) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * The request never got an answer: no connection, server unreachable, or timed out.
 * Browsers and Node throw a TypeError or an AbortError; Expo's fetch on iOS and Android
 * throws its own FetchError, a plain Error whose message starts with "fetch failed:".
 */
export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && !(e instanceof ApiError) && (e.name === "AbortError" || e.message.startsWith("fetch failed:")));
}

/** Thin client for apps/api. Network failures are recognised by isNetworkError. */
export function createApi(baseUrl: string, opts: ApiOptions = {}) {
  const base = baseUrl.replace(/\/+$/, "");
  async function call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const t = opts.token?.();
      if (t) headers.Authorization = `Bearer ${t}`;
      const res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        credentials: "same-origin",
      });
      if (raw && res.ok) return (await res.text()) as T;
      const data = await res.json().catch(() => null);
      if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/signup") && !path.startsWith("/auth/password") && path !== "/auth/verify" && !path.startsWith("/d/")) opts.onUnauthorized?.();
      if (res.status === 402 && data) opts.onPlanLimit?.(data as PlanLimitInfo);
      if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? res.statusText, data);
      return data as T;
    } finally {
      clearTimeout(timer);
      if (method !== "GET") opts.onWrite?.();
    }
  }
  const client = opts.wantsToken ? { client: "app" as const } : {};
  /** Comments on a drawing package, from the team's page or the client's. */
  const commentsAt = (where: "drawing-packages" | "d") => (id: string) => {
    const at = `/${where}/${encodeURIComponent(id)}/comments`;
    return {
      list: () => call<PackageCommentState>("GET", at),
      add: (input: import("@signal/core").PackageCommentInput) => call<PackageCommentState>("POST", at, input),
      change: (comment: string, patch: import("@signal/core").PackageCommentPatch) => call<PackageCommentState>("PATCH", `${at}/${encodeURIComponent(comment)}`, patch),
      remove: (comment: string) => call<PackageCommentState>("DELETE", `${at}/${encodeURIComponent(comment)}`),
    };
  };
  return {
    health: () => call<{ ok: boolean }>("GET", "/health"),
    // Accounts
    signUp: (input: { email: string; password: string; name: string; teamName?: string; inviteCode?: string }) =>
      call<{ session: Session; token?: string }>("POST", "/auth/signup", { ...input, ...client }),
    logIn: (email: string, password: string) => call<{ session: Session; token?: string }>("POST", "/auth/login", { email, password, ...client }),
    /** Preview builds only: sign in as the demo account (404 everywhere else). */
    demoLogin: () => call<{ session: Session }>("POST", "/auth/demo"),
    /** Which sign-in methods the server offers. */
    /** Answers to the questions after sign-up; `next` is the page to open. */
    saveOnboarding: (answers: OnboardingAnswers & { skipped?: boolean }) =>
      call<{ session: Session; next: string }>("POST", "/me/onboarding", answers),
    /** A guided tour was shown: don't open it by itself again. */
    tourSeen: (tour: SeenId) => call<{ ok: true }>("POST", "/me/tours", { tour }),
    /** Something someone wants to tell us, sent to our inbox. */
    sendFeedback: (input: FeedbackInput) => call<{ ok: true }>("POST", "/me/feedback", input),
    providers: () =>
      call<{ google: boolean; apple?: boolean; appleWeb?: { clientId: string; redirectUri: string }; passwordReset?: boolean; uploads?: boolean }>("GET", "/auth/providers").catch(() => ({ google: false, apple: false, appleWeb: undefined, passwordReset: false, uploads: false })),
    /** Email a password reset link (answers the same whether or not the account exists). */
    forgotPassword: (email: string) => call<{ ok: true }>("POST", "/auth/password/forgot", { email }),
    /** Who a reset link is for; 404 when it has expired. */
    resetInfo: (token: string) => call<{ email: string; name: string }>("GET", `/auth/password/reset/${encodeURIComponent(token)}`),
    resetPassword: (token: string, password: string) =>
      call<{ session: Session; token?: string }>("POST", "/auth/password/reset", { token, password, ...client }),
    verifyEmail: (token: string) => call<{ user: Session["user"] }>("POST", "/auth/verify", { token }),
    resendVerification: () => call<{ ok: true; sent: boolean }>("POST", "/auth/verify/resend", {}),
    /** Where to send the browser to sign in with Google (see apps/api /auth/google). */
    googleUrl: (p: { invite?: string; app?: { returnUrl: string; challenge: string } } = {}) => {
      const q = new URLSearchParams();
      if (p.invite) q.set("invite", p.invite);
      if (p.app) {
        q.set("client", "app");
        q.set("return", p.app.returnUrl);
        q.set("challenge", p.app.challenge);
      }
      const qs = q.toString();
      return `${base}/auth/google${qs ? `?${qs}` : ""}`;
    },
    /** Mobile: swap the one-time code from a Google sign-in for a session token. */
    googleExchange: (code: string, verifier: string) =>
      call<{ session: Session; token?: string }>("POST", "/auth/google/exchange", { code, verifier }),
    /** iOS: sign in with the identity token from Sign in with Apple, the raw nonce hashed into it, and the name Apple gives only the first time. */
    appleSignIn: (p: { identityToken: string; nonce: string; name?: string; inviteCode?: string }) =>
      call<{ session: Session; token?: string }>("POST", "/auth/apple", p),
    logOut: () => call<{ ok: true }>("POST", "/auth/logout", {}),
    /** What deleting the account would do: teams deleted with it, teams left, and anything blocking it. */
    deletionPlan: () =>
      call<{
        blockers: string[];
        teamsDeleted: { id: string; name: string; projects: number; subscriptionId: string | null }[];
        teamsLeft: { id: string; name: string; heir: string | null; projects: number }[];
      }>("GET", "/me/deletion"),
    /** Deletes the signed-in account for good. */
    deleteAccount: () => call<{ ok: true; teamsDeleted: number; teamsLeft: number }>("POST", "/me/delete", { confirm: "DELETE" }),
    me: () => call<Session>("GET", "/auth/me"),
    // Settings > Account
    updateProfile: (p: { name: string }) => call<Session>("PATCH", "/me", p),
    changeEmail: (email: string, password?: string) => call<Session>("PUT", "/me/email", { email, password }),
    avatarUpload: (contentType: string) => call<{ key: string; maxBytes: number; url: string; fields: Record<string, string> }>("POST", "/me/avatar/upload", { contentType }),
    setAvatar: (key: string | null) => call<Session>("PUT", "/me/avatar", { key }),
    /** Where a person's picture is shown from (null when they have none). */
    avatarUrl: (userId: string, version: string | null | undefined) => (version ? `${base}/users/${encodeURIComponent(userId)}/avatar?v=${encodeURIComponent(version)}` : null),
    fonts: () => call<TeamFont[]>("GET", "/team/fonts"),
    fontUpload: (format: TeamFont["format"]) => call<{ id: string; key: string; maxBytes: number; url: string; fields: Record<string, string> }>("POST", "/team/fonts/upload", { format }),
    addFont: (f: { id: string; key: string; family: string; weight: number; style: TeamFont["style"]; format: TeamFont["format"]; fileName: string; licenceNote: string; licensed: true }) =>
      call<TeamFont>("POST", "/team/fonts", f),
    removeFont: (id: string) => call<{ ok: true }>("DELETE", `/team/fonts/${encodeURIComponent(id)}`),
    fontFileUrl: (id: string) => `${base}/team/fonts/${encodeURIComponent(id)}/file`,
    // Settings > Notifications, and the inbox
    notificationPrefs: () => call<NotificationPrefs>("GET", "/me/notification-prefs"),
    setNotificationPrefs: (p: Partial<NotificationPrefs>) => call<NotificationPrefs>("PUT", "/me/notification-prefs", p),
    notifications: (after?: string) => call<InboxItem[]>("GET", `/me/notifications${after ? `?after=${encodeURIComponent(after)}` : ""}`),
    notificationCounts: () => call<{ unread: number; requests: number }>("GET", "/me/notifications/counts"),
    markNotificationsRead: (ids?: string[]) => call<{ ok: true }>("POST", "/me/notifications/read", { ids }),
    // Rigg Survey's push notifications: this phone's APNs/FCM token
    registerPushDevice: (d: { token: string; platform: "ios" | "android"; sandbox?: boolean }) => call<{ ok: true }>("POST", "/me/push-devices", d),
    removePushDevice: (token: string) => call<{ ok: true }>("POST", "/me/push-devices/remove", { token }),
    // Settings > Security
    sessions: () => call<SessionSummary[]>("GET", "/me/sessions"),
    endSession: (id: string | "others") => call<{ ended: number }>("DELETE", `/me/sessions/${encodeURIComponent(id)}`),
    changePassword: (password: string, current?: string) => call<Session>("PUT", "/me/password", { current, password }),
    /** People who can open a flowmap's project, to @mention in comments. */
    optionPeople: (optionId: string) => call<Person[]>("GET", `/options/${encodeURIComponent(optionId)}/people`),
    switchTeam: (teamId: string) => call<Session>("POST", "/auth/team", { teamId }),
    invite: (code: string) => call<{ teamName: string; email: string; role: TeamRole }>("GET", `/auth/invites/${encodeURIComponent(code)}`),
    acceptInvite: (code: string) => call<Session>("POST", `/auth/invites/${encodeURIComponent(code)}/accept`, {}),
    team: () => call<TeamInfo>("GET", "/team"),
    /** Owners and admins: every project's stage and value, and client approvals. */
    teamOverview: () => call<TeamOverview>("GET", "/team/overview"),
    // RiggStudio staff only (404 for everyone else)
    insights: (days: InsightRange, includeInternal = false) =>
      call<Insights>("GET", `/admin/insights?days=${days}${includeInternal ? "&internal=include" : ""}`),
    accountsCsv: (includeInternal = false) => call<string>("GET", `/admin/users.csv${includeInternal ? "?internal=include" : ""}`, undefined, true),
    // Plans and billing (Paddle)
    billing: () => call<BillingInfo>("GET", "/billing"),
    /** A link to Paddle's customer portal: invoices, payment method, cancel. */
    billingPortal: (to?: "card") => call<{ url: string }>("POST", "/billing/portal", to ? { to } : undefined),
    /** Starts a paused plan again, or calls off a cancellation that hasn't happened yet. */
    resumePlan: () => call<{ ok: true }>("POST", "/billing/resume"),
    /** Switch an existing subscription to another plan or interval (prorated). */
    startCheckout: (plan: "pro" | "team", interval: "month" | "year") => call<{ url: string }>("POST", "/billing/checkout", { plan, interval }),
    changePlan: (plan: "pro" | "team", interval: "month" | "year") => call<{ ok: true }>("POST", "/billing/change", { plan, interval }),
    /** Paddle.js settings for the public payment page (no session needed). */
    paddleJs: () => call<{ environment: "sandbox" | "production"; clientToken: string } | null>("GET", "/billing/paddle-js"),
    renameTeam: (name: string) => call<{ id: string; name: string }>("PATCH", "/team", { name }),
    teamLogoUpload: (contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", "/team/logo/upload", { contentType }),
    /** Save an uploaded logo's key, or null to remove the logo. */
    setTeamLogo: (key: string | null) => call<{ logoUrl: string | null }>("PUT", "/team/logo", { key }),
    /** An SVG logo: the server cleans it (no scripts, links or outside references) and keeps that. */
    setTeamSvgLogo: (svg: string) => call<{ logoUrl: string | null }>("POST", "/team/logo/svg", { svg }),
    /** Change team preferences (owners and admins); null puts a field back to its default. */
    updateTeamSettings: (patch: { [K in keyof TeamSettings]?: TeamSettings[K] | null }) => call<TeamSettings>("PATCH", "/team/settings", patch),
    createInvite: (input: { role?: TeamRole; seat?: TeamSeat; rights?: SeatRights; email?: string }) => call<{ invite: Invite; code: string }>("POST", "/team/invites", input),
    /** Owners and admins: move a member to an editor or a viewer seat (closes any seat request). */
    setSeat: (userId: string, seat: TeamSeat) => call<unknown>("PUT", `/team/members/${userId}/seat`, { seat }),
    /** Owners and admins: a member's seat type (rights per kind of file); the seat follows. */
    setRights: (userId: string, rights: SeatRights) => call<unknown>("PUT", `/team/members/${userId}/rights`, { rights }),
    /** A viewer asks the team's admins for an editor seat, or withdraws the request. Returns the session. */
    requestSeat: (asked = true) => call<Session>("POST", "/team/seat-request", { asked }),
    /** Owners and admins: turn a seat request down. */
    declineSeatRequest: (userId: string) => call<unknown>("DELETE", `/team/members/${userId}/seat-request`),
    revokeInvite: (id: string) => call<{ ok: true }>("DELETE", `/team/invites/${id}`),
    setRole: (userId: string, role: TeamRole) => call<unknown>("PATCH", `/team/members/${userId}`, { role }),
    /** Remove someone (or leave). Their projects go to `transferTo`, else to whoever removes them (or, leaving, to a team owner). */
    removeMember: (userId: string, transferTo?: string) =>
      call<{ ok: true; projectsMoved: number }>("DELETE", `/team/members/${userId}${transferTo ? `?transferTo=${encodeURIComponent(transferTo)}` : ""}`),
    /** Owners and admins: every project in the team, with who owns it. */
    teamProjects: () => call<TeamProject[]>("GET", "/team/projects"),
    /** Owners and admins: the team's audit log, newest first; `next` fetches the page after. */
    auditLog: (f: AuditFilter = {}) => call<{ events: AuditEvent[]; next: string | null }>("GET", `/team/audit${auditQuery(f)}`),
    /** The audit log (with the same filters) as CSV text. */
    auditCsv: (f: AuditFilter = {}) => call<string>("GET", `/team/audit${auditQuery({ ...f, before: undefined, limit: undefined }, "csv")}`, undefined, true),
    // Sign in with Rigg: the approval page (the app's own query parameters are passed on) and connected agents
    agentSignIn: (request: Record<string, string>) => call<AgentSignInRequest>("POST", "/oauth/request", request),
    /** Allow or refuse it; send the browser to `redirect` either way. */
    answerAgentSignIn: (request: Record<string, string>, teamId: string, allow: boolean) => call<{ redirect: string }>("POST", "/oauth/approve", { request, teamId, allow }),
    connectedAgents: () => call<ConnectedAgent[]>("GET", "/me/agents"),
    disconnectAgent: (id: string) => call<void>("DELETE", `/me/agents/${encodeURIComponent(id)}`),
    // Integrations (owners and admins): API keys and webhooks
    apiKeys: () => call<ApiKeyInfo[]>("GET", "/team/api-keys"),
    /** Make a key; `key` is the only time the whole key is returned. */
    createApiKey: (name: string) => call<{ key: string; apiKey: ApiKeyInfo }>("POST", "/team/api-keys", { name }),
    revokeApiKey: (id: string) => call<ApiKeyInfo>("DELETE", `/team/api-keys/${encodeURIComponent(id)}`),
    webhooks: () => call<{ webhooks: WebhookInfo[]; events: string[] }>("GET", "/team/webhooks"),
    /** Add an endpoint; `secret` is shown here and when rotated, nowhere else. */
    createWebhook: (input: { url: string; description?: string; events: string[] }) => call<{ webhook: WebhookInfo; secret: string }>("POST", "/team/webhooks", input),
    updateWebhook: (id: string, patch: { url?: string; description?: string; events?: string[]; active?: boolean }) =>
      call<WebhookInfo>("PATCH", `/team/webhooks/${encodeURIComponent(id)}`, patch),
    deleteWebhook: (id: string) => call<{ ok: true }>("DELETE", `/team/webhooks/${encodeURIComponent(id)}`),
    rotateWebhookSecret: (id: string) => call<{ secret: string }>("POST", `/team/webhooks/${encodeURIComponent(id)}/secret`),
    webhookDeliveries: (id: string) => call<WebhookDelivery[]>("GET", `/team/webhooks/${encodeURIComponent(id)}/deliveries`),
    testWebhook: (id: string) => call<WebhookDelivery | null>("POST", `/team/webhooks/${encodeURIComponent(id)}/test`),
    retryWebhookDelivery: (id: string, deliveryId: string) =>
      call<{ ok: true }>("POST", `/team/webhooks/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/retry`),
    /** Hand a project to someone else in its team. */
    transferProject: (projectId: string, userId: string) => call<ProjectSharing>("PUT", `/projects/${encodeURIComponent(projectId)}/owner`, { userId }),
    /** Note a file made on this device (a PDF, a CSV…) in the team's audit log. Never throws. */
    exported: (kind: ItemKind, id: string, format: string, what?: string) =>
      call<{ ok: true }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/exported`, { format, what }).catch(() => undefined),
    /**
     * Ask to make a paid-plan export (a CAD, Visio, HTML or XML file, or one with Advanced… settings), and note it
     * in the audit log. Call it before making the file: throws ApiError 402 when the project's team is on Free.
     */
    startAdvancedExport: (kind: ItemKind, id: string, format: string, what?: string) =>
      call<{ ok: true }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/exported`, { format, what, advanced: true }),
    // Dashboard: what this person opened lately and starred
    myFiles: () => call<MyFiles>("GET", "/me/files"),
    /** Projects, surveys, flowmaps and what's drawn in them, best match first. */
    search: (q: string, limit = 8) => call<SearchResults>("GET", `/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    /** Note that the person opened a project, survey (room id) or flowmap. */
    opened: (kind: ItemKind, id: string) => call<{ ok: true }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/opened`, {}),
    star: (kind: ItemKind, id: string, starred: boolean) =>
      call<{ ok: true; starred: boolean }>("PUT", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/star`, { starred }),
    /** Take a file off this person's Recent list. */
    removeRecent: (kind: ItemKind, id: string) => call<{ ok: true }>("DELETE", `/me/recent/${kind}/${encodeURIComponent(id)}`),
    /** The Trash: moving there is undone by restore; after 30 days it's gone for good. */
    trash: () => call<TrashItem[]>("GET", "/trash"),
    moveToTrash: (kind: ItemKind, id: string) => call<{ ok: true }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/trash`, {}),
    restore: (kind: ItemKind, id: string) => call<{ ok: true }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/restore`, {}),
    /** A copy: a project with everything in it, a room ("survey") with its sketch and flowmaps, or a flowmap in the same room. */
    duplicate: (kind: ItemKind, id: string) => call<{ id: string }>("POST", `/${ITEM_PATH[kind]}/${encodeURIComponent(id)}/duplicate`, {}),
    renameProject: (id: string, name: string) => call<ProjectSummary>("PATCH", `/projects/${encodeURIComponent(id)}`, { name }),
    projectPricing: (id: string) => call<ProjectPricingInfo>("GET", `/projects/${encodeURIComponent(id)}/pricing`),
    /** A project's currency and taxes (needs edit access). Fields left out follow the team. */
    setProjectPricing: (id: string, pricing: ProjectPricing) => call<Pricing>("PUT", `/projects/${encodeURIComponent(id)}/pricing`, pricing),
    renameOption: (id: string, name: string) => call<Option>("PATCH", `/options/${encodeURIComponent(id)}`, { name }),
    /** The sketch versions behind a flowmap: the one it is based on and the latest. */
    optionSite: (id: string) => call<OptionSite>("GET", `/options/${encodeURIComponent(id)}/site`),
    /** The engineer has looked at a newer sketch version: count the flowmap as based on it. */
    /** Base the flowmap on a sketch version; without one, on the sketch as it is now (kept as a new version if it changed). */
    markReviewed: (id: string, rev?: number) => call<Option>("POST", `/options/${encodeURIComponent(id)}/reviewed`, rev === undefined ? {} : { rev }),
    // Projects
    /** The retired built-in catalog: only to resolve products that older designs point at. */
    products: () => call<Product[]>("GET", "/catalog/products"),
    /** The team's private library of devices, racks and cables. */
    library: () => call<Product[]>("GET", "/library"),
    saveLibraryItem: (item: Product) => call<Product>("PUT", `/library/${encodeURIComponent(item.id)}`, item),
    /** Save cells edited in the library's grid: at most 500 items a call. Returns them as saved, with prices dated. */
    saveLibraryItems: (items: Product[], remove: string[] = []) => call<Product[]>("POST", "/library/save", { items, remove }),
    deleteLibraryItem: (id: string) => call<{ ok: true }>("DELETE", `/library/${encodeURIComponent(id)}`),
    /** Merge duplicates into `keepId`, which takes what it lacks from the others; they are removed. */
    mergeLibrary: (keepId: string, ids: string[]) => call<Product>("POST", "/library/merge", { keepId, ids }),
    /** Save the new and changed items of a supplier price list together (see core planPriceListImport). */
    importLibrary: (input: { source: string; fileName?: string; items: Product[] }) => call<{ added: number; updated: number }>("POST", "/library/import", input),
    /** Library items a flowmap uses that were edited since it last reviewed them (core libraryChanges). */
    libraryUpdates: (optionId: string) => call<LibraryUpdate[]>("GET", `/options/${encodeURIComponent(optionId)}/library-updates`),
    /** These changes were accepted or ignored in the flowmap. `seen`: the item as it was shown. */
    reviewLibraryUpdate: (optionId: string, input: { productId: string; attributes: LibraryAttribute[]; seen: Product }) =>
      call<{ ok: true }>("POST", `/options/${encodeURIComponent(optionId)}/library-updates`, input),
    /** The Rigg catalog: product facts teams chose to share. Not available on every server. */
    catalogStatus: () => call<{ available: boolean; sharing?: boolean }>("GET", "/shared-catalog/status"),
    searchCatalog: (q: string, opts: { category?: string; offset?: number; limit?: number } = {}) =>
      call<CatalogResults>("GET", `/shared-catalog?${new URLSearchParams({ q, ...(opts.category ? { category: opts.category } : {}), offset: String(opts.offset ?? 0), ...(opts.limit ? { limit: String(opts.limit) } : {}) })}`),
    /** Add a catalog product to the team's library without a price, or fill in the blanks of the one they have. */
    takeFromCatalog: (id: string) => call<{ item: Product; added: boolean }>("POST", `/shared-catalog/${encodeURIComponent(id)}/take`),
    /** Owners and admins: whether the team shares its product facts. */
    catalogSharing: () => call<CatalogSharingInfo>("GET", "/team/catalog-sharing"),
    /** `terms` is the wording shown when turning it on. Turning it off takes back everything shared. */
    setCatalogSharing: (input: { on: true; terms: string } | { on: false }) => call<CatalogSharingInfo>("PUT", "/team/catalog-sharing", input),
    setLibraryItemPrivate: (id: string, keepPrivate: boolean) => call<{ ok: true }>("PUT", `/library/${encodeURIComponent(id)}/keep-private`, { keepPrivate }),
    /** The team's room templates: a room's sketch and flowmaps, saved to start new rooms from. */
    templates: () => call<RoomTemplate[]>("GET", "/templates"),
    saveRoomAsTemplate: (roomId: string, name: string) => call<RoomTemplate>("POST", `/rooms/${encodeURIComponent(roomId)}/template`, { name }),
    roomFromTemplate: (projectId: string, templateId: string, name?: string) =>
      call<Room>("POST", `/projects/${encodeURIComponent(projectId)}/rooms/from-template`, { templateId, name }),
    /** The flowmap a template (starter or the team's) brings, to add into an open flowmap. */
    templateDesign: (id: string) => call<RoomDesign>("GET", `/templates/${encodeURIComponent(id)}/design`),
    renameTemplate: (id: string, name: string) => call<RoomTemplate>("PATCH", `/templates/${encodeURIComponent(id)}`, { name }),
    deleteTemplate: (id: string) => call<{ ok: true }>("DELETE", `/templates/${encodeURIComponent(id)}`),
    /** A project's proposals; a new one starts from its rooms' sketches and default flowmaps. */
    proposals: (projectId: string) => call<ProposalSummary[]>("GET", `/projects/${encodeURIComponent(projectId)}/proposals`),
    createProposal: (projectId: string, input: { name?: string; doc?: import("@signal/core").ProposalDoc; include?: import("@signal/core").ProposalInclude; paper?: import("@signal/core").PaperSize; orientation?: "portrait" | "landscape" } = {}) =>
      call<Proposal>("POST", `/projects/${encodeURIComponent(projectId)}/proposals`, input),
    proposal: (id: string) => call<Proposal>("GET", `/proposals/${encodeURIComponent(id)}`),
    saveProposal: (id: string, input: { name?: string; doc?: import("@signal/core").ProposalDoc }) => call<Proposal>("PATCH", `/proposals/${encodeURIComponent(id)}`, input),
    /** What a budget proposal from a room's sketch would come to, by budget tier. Nothing is saved. */
    quickProposalPreview: (roomId: string, roomType: import("@signal/core").RoomType) =>
      call<Pick<QuickProposal, "drawn" | "tiers">>("POST", `/rooms/${encodeURIComponent(roomId)}/quick-proposal/preview`, { roomType }),
    /** A budget proposal straight from a room's sketch, with an indicative flowmap and BOM. */
    quickProposal: (roomId: string, input: { roomType: import("@signal/core").RoomType; tiers?: string[]; paper?: import("@signal/core").PaperSize; replace?: { optionId: string; proposalId: string } }) =>
      call<QuickProposal>("POST", `/rooms/${encodeURIComponent(roomId)}/quick-proposal`, input),
    /** A proposal as it prints, to make a PDF from. `units`: "points" for iOS. */
    proposalPrint: (id: string, units: "css" | "points" = "css") =>
      call<{ name: string; html: string; widthMm: number; heightMm: number; pageCount: number }>("GET", `/proposals/${encodeURIComponent(id)}/print?units=${units}`),
    duplicateProposal: (id: string) => call<Proposal>("POST", `/proposals/${encodeURIComponent(id)}/duplicate`),
    deleteProposal: (id: string) => call<{ ok: true }>("DELETE", `/proposals/${encodeURIComponent(id)}`),
    /** A project's drawing packages; a new one starts from each room's default flowmap. */
    drawingPackages: (projectId: string) => call<DrawingPackageSummary[]>("GET", `/projects/${encodeURIComponent(projectId)}/drawing-packages`),
    createDrawingPackage: (projectId: string, input: { name?: string; unit?: import("@signal/core").LengthUnit } = {}) =>
      call<DrawingPackage>("POST", `/projects/${encodeURIComponent(projectId)}/drawing-packages`, input),
    drawingPackage: (id: string) => call<DrawingPackage>("GET", `/drawing-packages/${encodeURIComponent(id)}`),
    saveDrawingPackage: (id: string, input: { name?: string; doc?: import("@signal/core").PackageDoc; /** Devices moved, by flowmap. */ places?: Record<string, import("@signal/core").PlacesPatch> }) => call<DrawingPackage>("PATCH", `/drawing-packages/${encodeURIComponent(id)}`, input),
    /** A signed form to upload a floor plan for a package (straight to storage). */
    packagePlanUpload: (id: string, contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/drawing-packages/${encodeURIComponent(id)}/plan/upload`, { contentType }),
    duplicateDrawingPackage: (id: string) => call<DrawingPackage>("POST", `/drawing-packages/${encodeURIComponent(id)}/duplicate`),
    deleteDrawingPackage: (id: string) => call<{ ok: true }>("DELETE", `/drawing-packages/${encodeURIComponent(id)}`),
    /** Keep the package as it is now under a name. */
    savePackageVersion: (id: string, input: import("@signal/core").VersionInput) => call<DrawingPackage>("POST", `/drawing-packages/${encodeURIComponent(id)}/versions`, input),
    packageVersion: (id: string, versionId: string) => call<PackageVersion>("GET", `/drawing-packages/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`),
    labelPackageVersion: (id: string, versionId: string, label: { name: string; description?: string }) => call<DrawingPackage>("PATCH", `/drawing-packages/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`, label),
    removePackageVersion: (id: string, versionId: string) => call<DrawingPackage>("DELETE", `/drawing-packages/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`),
    /** The clients a package is shared with. */
    packageShares: (id: string) => call<PackageShares>("GET", `/drawing-packages/${encodeURIComponent(id)}/shares`),
    /** Share it and email them a way in. For someone it is shared with already, the email goes out again. */
    sharePackage: (id: string, input: { email: string; message?: string }) => call<PackageShares>("POST", `/drawing-packages/${encodeURIComponent(id)}/shares`, input),
    unsharePackage: (id: string, shareId: string) => call<PackageShares>("DELETE", `/drawing-packages/${encodeURIComponent(id)}/shares/${encodeURIComponent(shareId)}`),
    /** Everyone who can be mentioned on a package: the team, and its clients who have signed in. */
    packagePeople: (id: string) => call<Person[]>("GET", `/drawing-packages/${encodeURIComponent(id)}/people`),
    packageComments: commentsAt("drawing-packages"),
    // The page a client opens. What they may see goes by their email, whichever way they signed in.
    sharedPackage: (id: string, locale?: string) => call<SharedPackage>("GET", `/d/${encodeURIComponent(id)}${locale ? `?locale=${encodeURIComponent(locale)}` : ""}`),
    /** Email a way in, if it is shared with them. The answer doesn't say. */
    sharedPackageLink: (id: string, email: string) => call<{ ok: true }>("POST", `/d/${encodeURIComponent(id)}/link`, { email }),
    /** Whose link this is, without using it up. */
    sharedPackageKey: (id: string, key: string) => call<{ email: string }>("POST", `/d/${encodeURIComponent(id)}/sign-in/check`, { key }),
    sharedPackageSignIn: (id: string, by: { key: string } | { email: string; code: string }) => call<{ name: string }>("POST", `/d/${encodeURIComponent(id)}/sign-in`, by),
    sharedPackageName: (id: string, name: string) => call<{ ok: true }>("POST", `/d/${encodeURIComponent(id)}/name`, { name }),
    sharedPackageSignOut: () => call<{ ok: true }>("POST", "/d/sign-out", {}),
    sharedPackageComments: commentsAt("d"),
    /** A project's independent BOMs (a flowmap's own BOM is its BOM tab). */
    bomSheets: (projectId: string) => call<BomSheetSummary[]>("GET", `/projects/${encodeURIComponent(projectId)}/bom-sheets`),
    createBomSheet: (projectId: string, input: { name?: string; doc?: import("@signal/core").BomSheetDoc; sourceOptionId?: string } = {}) =>
      call<BomSheet>("POST", `/projects/${encodeURIComponent(projectId)}/bom-sheets`, input),
    bomSheet: (id: string) => call<BomSheet>("GET", `/bom-sheets/${encodeURIComponent(id)}`),
    saveBomSheet: (id: string, input: { name?: string; doc?: import("@signal/core").BomSheetDoc }) => call<BomSheet>("PATCH", `/bom-sheets/${encodeURIComponent(id)}`, input),
    duplicateBomSheet: (id: string) => call<BomSheet>("POST", `/bom-sheets/${encodeURIComponent(id)}/duplicate`),
    deleteBomSheet: (id: string) => call<{ ok: true }>("DELETE", `/bom-sheets/${encodeURIComponent(id)}`),
    /** Link a sheet back to the flowmap it came from, or to `optionId` when it has none; `choices` by RelinkRow id (core relinkDiff, linkDiff). */
    relinkBomSheet: (id: string, choices: Record<string, import("@signal/core").RelinkChoice>, optionId?: string) =>
      call<{ optionId: string; /** Set when the flowmap had a BOM already: this one is beside it. */ bomId?: string; option: Option; differences: number }>("POST", `/bom-sheets/${encodeURIComponent(id)}/relink`, { choices, optionId }),
    proposalImageUpload: (id: string, contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/proposals/${encodeURIComponent(id)}/images/upload`, { contentType }),
    proposalImage: (id: string, key: string) => call<{ url: string }>("GET", `/proposals/${encodeURIComponent(id)}/image?key=${encodeURIComponent(key)}`),
    projects: () => call<ProjectSummary[]>("GET", "/projects"),
    /** Projects other teams shared with you. */
    sharedProjects: () => call<ProjectSummary[]>("GET", "/shared-projects"),
    // Sharing
    sharing: (projectId: string) => call<ProjectSharing>("GET", `/projects/${encodeURIComponent(projectId)}/share`),
    setGeneralAccess: (projectId: string, generalAccess: GeneralAccess, generalRole: ProjectRole) =>
      call<ProjectSharing>("PUT", `/projects/${encodeURIComponent(projectId)}/share`, { generalAccess, generalRole }),
    inviteToProject: (projectId: string, emails: string[], role: ProjectRole) =>
      call<ProjectSharing>("POST", `/projects/${encodeURIComponent(projectId)}/share/invites`, { emails, role }),
    setProjectMemberRole: (projectId: string, email: string, role: ProjectRole) =>
      call<ProjectSharing>("PATCH", `/projects/${encodeURIComponent(projectId)}/share/members/${encodeURIComponent(email)}`, { role }),
    removeProjectMember: (projectId: string, email: string) =>
      call<ProjectSharing>("DELETE", `/projects/${encodeURIComponent(projectId)}/share/members/${encodeURIComponent(email)}`),
    project: (id: string) => call<ProjectTree>("GET", `/projects/${id}`),
    /** A fingerprint of everything in the project: it changes when anything there is saved, added or deleted. */
    projectStamp: (id: string) => call<{ stamp: string }>("GET", `/projects/${encodeURIComponent(id)}/stamp`),
    createProject: (input: { id?: string; name: string; client?: string; site?: string; description?: string }) =>
      call<Project>("POST", "/projects", input),
    /** Add a copy of the sample project to the current team. */
    addSampleProject: () => call<Project>("POST", "/sample-project", {}),
    /** A signed form to upload a cover image straight to storage. */
    coverUpload: (projectId: string, contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/projects/${encodeURIComponent(projectId)}/cover/upload`, { contentType }),
    /** Use an uploaded image as the project's cover; null goes back to the map snapshot. */
    setCover: (projectId: string, key: string | null) => call<ProjectSummary>("PUT", `/projects/${encodeURIComponent(projectId)}/cover`, { key }),
    createRoom: (projectId: string, room: { id: string; name: string; code?: string; type?: RoomType; surveyedBy?: string }) =>
      call<Room>("POST", `/projects/${projectId}/rooms`, room),
    room: (id: string) => call<Room>("GET", `/rooms/${id}`),
    /** The sketch's saved version only, to check cheaply whether someone else saved it. */
    roomVersion: (id: string) => call<{ surveyVersion: number }>("GET", `/rooms/${encodeURIComponent(id)}/version`),
    /** A signed form to upload a floor plan image for a room's sketch (straight to storage). */
    planUpload: (roomId: string, contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/rooms/${encodeURIComponent(roomId)}/plan/upload`, { contentType }),
    /** A short-lived link to the floor plan the saved sketch shows. */
    planUrl: (roomId: string) => call<{ url: string }>("GET", `/rooms/${encodeURIComponent(roomId)}/plan`),
    /** A signed form to upload a picture dropped on a sketch ("rooms") or a flowmap ("options"). */
    imageUpload: (on: "rooms" | "options", id: string, contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/${on}/${encodeURIComponent(id)}/images/upload`, { contentType }),
    /** A short-lived link to a picture the saved sketch or flowmap shows. */
    imageUrl: (on: "rooms" | "options", id: string, key: string) =>
      call<{ url: string }>("GET", `/${on}/${encodeURIComponent(id)}/image?key=${encodeURIComponent(key)}`),
    /** A signed form to upload a survey photo, video or voice note straight to storage. */
    surveyMediaUpload: (roomId: string, kind: "photo" | "video" | "audio", contentType: string) =>
      call<{ key: string; url: string; fields: Record<string, string>; maxBytes: number }>("POST", `/rooms/${encodeURIComponent(roomId)}/media/upload`, { kind, contentType }),
    /** A short-lived link to an uploaded survey photo, video or voice note, read through a sketch ("rooms") or a flowmap ("options"). */
    surveyMediaUrl: (on: "rooms" | "options", id: string, key: string) =>
      call<{ url: string }>("GET", `/${on}/${encodeURIComponent(id)}/media?key=${encodeURIComponent(key)}`),
    renameRoom: (id: string, name: string) => call<Room>("PATCH", `/rooms/${id}`, { name }),
    /** Move a room, with its sketch and flowmaps, to another project of the team. */
    /** What happened to a flowmap and the sketch it was made from, newest first. */
    optionHistory: (id: string) => call<{ events: AuditEvent[] }>("GET", `/options/${encodeURIComponent(id)}/history`),
    /** A flowmap's kept versions, newest first, and when the flowmap itself last changed. */
    flowmapVersions: (id: string) => call<{ current: { at: string; editedBy: string }; versions: FlowmapVersionInfo[] }>("GET", `/options/${encodeURIComponent(id)}/versions`),
    flowmapVersion: (id: string, versionId: string) => call<FlowmapVersion>("GET", `/options/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`),
    /** Save the flowmap, as last saved on the server, to its version history with a name. */
    saveFlowmapVersion: (id: string, label: { name: string; description?: string }) => call<FlowmapVersionInfo>("POST", `/options/${encodeURIComponent(id)}/versions`, label),
    /** Name a version or change its name; an empty name makes it an unnamed one again. */
    labelFlowmapVersion: (id: string, versionId: string, label: { name: string; description?: string }) =>
      call<FlowmapVersionInfo>("PATCH", `/options/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`, label),
    /** Put the flowmap back to a version, as a new save. The way it was is kept in the history. */
    restoreFlowmapVersion: (id: string, versionId: string, liveId?: string) =>
      call<Option>("POST", `/options/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/restore`, liveId ? { liveId } : {}),
    /** A new flowmap in the same room, started from a version. */
    copyFlowmapVersion: (id: string, versionId: string, name?: string) =>
      call<Option>("POST", `/options/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/copy`, name ? { name } : {}),
    flowmapVersionImage: (id: string, versionId: string, key: string) =>
      call<{ url: string }>("GET", `/options/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/image?key=${encodeURIComponent(key)}`),
    sketchHistory: (id: string) => call<{ events: AuditEvent[] }>("GET", `/rooms/${encodeURIComponent(id)}/history`),
    moveRoom: (id: string, projectId: string) => call<Room>("POST", `/rooms/${encodeURIComponent(id)}/move`, { projectId }),
    renameSketch: (id: string, sketchName: string) => call<Room>("PATCH", `/rooms/${id}`, { sketchName }),
    setRoomType: (id: string, type: RoomType) => call<Room>("PATCH", `/rooms/${id}`, { type }),
    saveSurvey: (id: string, baseVersion: number, survey: RoomDesign) =>
      call<Room>("PUT", `/rooms/${id}/survey`, { baseVersion, survey, places: true, siteWork: true, connectors: true, sizes: true }),
    setSurveyStatus: (id: string, status: SurveyStatus) => call<Room>("POST", `/rooms/${id}/survey/status`, { status }),
    option: (id: string) => call<Option>("GET", `/options/${id}`),
    /** liveId: this editor's live connection, so the server doesn't echo the save back to it. */
    saveDesign: (id: string, baseVersion: number, design: RoomDesign, liveId?: string) =>
      call<Option>("PUT", `/options/${id}/design`, { baseVersion, design, places: true, siteWork: true, connectors: true, sizes: true, ...(liveId ? { liveId } : {}) }),
    /** A one-use ticket for the map's live room; ticket null when the server has no live editing. */
    liveTicket: (id: string) => call<{ ticket: string | null; url: string | null }>("POST", `/options/${id}/live`),
    /** templateId: start from a built-in starter ("starter:<id>") or a team template instead of the room's sketch. */
    createOption: (roomId: string, option: { id?: string; name: string; templateId?: string }) => call<Option>("POST", `/rooms/${roomId}/options`, option),
    setOptionStatus: (id: string, status: OptionStatus) => call<Option>("POST", `/options/${id}/status`, { status }),
    issues: (id: string) => call<Issue[]>("GET", `/options/${id}/issues`),
    // Client approval links
    approvalLinks: (optionId: string) => call<ApprovalLink[]>("GET", `/options/${encodeURIComponent(optionId)}/approval-links`),
    /** send: email the link to clientEmail, with `message`. */
    createApprovalLink: (optionId: string, input: { clientName?: string; clientEmail?: string; send?: boolean; message?: string }) =>
      call<ApprovalLink & { sent: boolean }>("POST", `/options/${encodeURIComponent(optionId)}/approval-links`, input),
    revokeApprovalLink: (optionId: string, linkId: string) =>
      call<ApprovalLink>("DELETE", `/options/${encodeURIComponent(optionId)}/approval-links/${encodeURIComponent(linkId)}`),
    /** Public: the review page of a link (no account). */
    review: (token: string) => call<ApprovalReview>("GET", `/review/${encodeURIComponent(token)}`),
    decide: (token: string, input: { decision: ApprovalDecision; name: string; email: string; comment?: string }) =>
      call<ApprovalReview>("POST", `/review/${encodeURIComponent(token)}/decision`, input),
    proposalClientLink: (id: string) => call<ProposalClientLinkStatus>("GET", `/proposals/${encodeURIComponent(id)}/client-link`),
    createProposalClientLink: (id: string) => call<ProposalClientLinkStatus>("POST", `/proposals/${encodeURIComponent(id)}/client-link`),
    revokeProposalClientLink: (id: string) => call<ProposalClientLinkStatus>("DELETE", `/proposals/${encodeURIComponent(id)}/client-link`),
    /** Public: a proposal by its client link (no account). */
    proposalChoice: (id: string) => call<ProposalChoice>("GET", `/proposals/${encodeURIComponent(id)}/choice`),
    /** Make the choice link, or put today's prices on the one there is. */
    sendProposalChoice: (id: string) => call<ProposalChoice>("POST", `/proposals/${encodeURIComponent(id)}/choice`),
    revokeProposalChoice: (id: string) => call<ProposalChoice>("DELETE", `/proposals/${encodeURIComponent(id)}/choice`),
    approveProposalChoice: (id: string, answerId: string) => call<ProposalChoice>("POST", `/proposals/${encodeURIComponent(id)}/choice/${encodeURIComponent(answerId)}/approve`),
    sendBackProposalChoice: (id: string, answerId: string, note: string) => call<ProposalChoice>("POST", `/proposals/${encodeURIComponent(id)}/choice/${encodeURIComponent(answerId)}/send-back`, { note }),
    clientChoice: (token: string) => call<ClientChoice>("GET", `/c/${encodeURIComponent(token)}`),
    sendClientChoice: (token: string, input: { revision: number; picks: Record<string, string>; name: string; email?: string; note?: string }) => call<ClientChoice>("POST", `/c/${encodeURIComponent(token)}`, input),
    clientProposal: (token: string) => call<ClientProposal>("GET", `/p/${encodeURIComponent(token)}`),
    acceptProposal: (token: string, input: { name: string; initials: string; email?: string; signature: string; agree: true }) => call<ClientProposal>("POST", `/p/${encodeURIComponent(token)}/accept`, input),
    // Invoices
    invoices: (q: { projectId?: string; proposalId?: string } = {}) => {
      const qs = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
      return call<InvoiceList>("GET", `/invoices${qs ? `?${qs}` : ""}`);
    },
    invoice: (id: string) => call<Invoice>("GET", `/invoices/${encodeURIComponent(id)}`),
    createInvoice: (projectId: string, input: Partial<Pick<Invoice, "lines" | "billTo" | "terms" | "reference" | "notes" | "currency">> & { taxes?: { name: string; percent: number }[]; proposalId?: string; acceptanceId?: string } = {}) =>
      call<Invoice>("POST", `/projects/${encodeURIComponent(projectId)}/invoices`, input),
    updateInvoice: (id: string, patch: Partial<Pick<Invoice, "lines" | "billTo" | "terms" | "reference" | "notes" | "currency" | "issueDate" | "dueDate">> & { taxes?: { name: string; percent: number; amount?: number }[] }) =>
      call<Invoice>("PATCH", `/invoices/${encodeURIComponent(id)}`, patch),
    invoiceSources: (projectId: string) => call<InvoiceSources>("GET", `/projects/${encodeURIComponent(projectId)}/invoice-sources`),
    /** Replace a draft's lines (and taxes, currency) with a flowmap's BOM or a standalone BOM, at client prices. */
    fillInvoice: (id: string, input: { kind: InvoiceSourceKind; id: string; bomId?: string; detail: "lines" | "areas" | "total" }) =>
      call<Invoice & { skipped: number }>("POST", `/invoices/${encodeURIComponent(id)}/fill`, input),
    deleteInvoice: (id: string) => call<null>("DELETE", `/invoices/${encodeURIComponent(id)}`),
    sendInvoice: (id: string, input: { email?: boolean; message?: string } = {}) => call<Invoice>("POST", `/invoices/${encodeURIComponent(id)}/send`, input),
    voidInvoice: (id: string) => call<Invoice>("POST", `/invoices/${encodeURIComponent(id)}/void`),
    addInvoicePayment: (id: string, p: { amount: number; date: string; method: string; reference?: string; note?: string }) =>
      call<Invoice>("POST", `/invoices/${encodeURIComponent(id)}/payments`, p),
    removeInvoicePayment: (id: string, paymentId: string) => call<Invoice>("DELETE", `/invoices/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}`),
    /** CSV for Xero or QuickBooks Online; marks the invoices exported. */
    invoiceExport: (format: "xero" | "quickbooks", ids: string[] = [], dates?: "DMY" | "MDY") =>
      call<string>("GET", `/invoice-export?format=${format}${ids.length ? `&ids=${ids.map(encodeURIComponent).join(",")}` : ""}${dates ? `&dates=${dates}` : ""}`, undefined, true),
    proposalBilling: (id: string) => call<ProposalBilling>("GET", `/proposals/${encodeURIComponent(id)}/billing`),
    setProposalBilling: (id: string, schedule: ProposalBilling["schedule"]) => call<ProposalBilling>("PUT", `/proposals/${encodeURIComponent(id)}/billing`, schedule),
    raiseStageInvoice: (id: string, stageId: string) => call<Invoice>("POST", `/proposals/${encodeURIComponent(id)}/billing/${encodeURIComponent(stageId)}/invoice`),
    teamInvoicing: () => call<TeamInvoicing>("GET", "/team/invoicing"),
    updateTeamInvoicing: (patch: { invoicing?: TeamInvoicing["invoicing"] | null; company?: TeamInvoicing["company"] | null; nextNumber?: number }) =>
      call<TeamInvoicing>("PATCH", "/team/invoicing", patch),
    // QuickBooks / Xero
    accounting: () => call<AccountingOverview>("GET", "/team/accounting"),
    /** Where to send the browser to connect (it comes back to /team/accounting). */
    connectAccounting: (provider: AccountingProvider) => call<{ url: string }>("POST", `/team/accounting/${provider}/connect`),
    accountingOptions: (provider: AccountingProvider) => call<AccountingOptions>("GET", `/team/accounting/${provider}/options`),
    updateAccounting: (provider: AccountingProvider, settings: { [K in keyof AccountingSettings]?: AccountingSettings[K] | "" }) =>
      call<AccountingConnection>("PATCH", `/team/accounting/${provider}`, settings),
    disconnectAccounting: (provider: AccountingProvider) => call<null>("DELETE", `/team/accounting/${provider}`),
    pushAllToAccounting: (provider: AccountingProvider) => call<{ queued: number }>("POST", `/team/accounting/${provider}/push-all`),
    pushInvoice: (id: string, provider: AccountingProvider) => call<{ accounting: InvoiceSync[] }>("POST", `/invoices/${encodeURIComponent(id)}/accounting/${provider}`),
    /** Public: an invoice by its client link (no account). */
    clientInvoice: (token: string) => call<ClientInvoice>("GET", `/i/${encodeURIComponent(token)}`),
    bomCsv: (id: string) => call<string>("GET", `/options/${id}/bom?format=csv`, undefined, true),
  };
}

const ITEM_PATH = { project: "projects", survey: "rooms", option: "options" } as const;

export type Api = ReturnType<typeof createApi>;
