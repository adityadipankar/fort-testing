/**
 * Analytics for the web app (Google Analytics 4 + Microsoft Clarity, see
 * packages/analytics). Ids come from the build (VITE_GA_ID, VITE_CLARITY_ID,
 * set only for production deploys); without them nothing loads.
 *
 * Product events are sent from one place: `withTracking` wraps the API
 * client, so each successful call of interest becomes an event with a few
 * safe parameters (kinds, formats, counts: never names, emails or ids).
 */
import type { Api, Session } from "@signal/client";
import { beforePage, identify, initAnalytics, nameTab, normalizePath, setTraits, track, trackPage, type Params } from "@signal/analytics";

import { setErrorUser } from "./sentry";

export { track } from "@signal/analytics";

/** Pages titled with a customer's file name: the files, and the links clients open. */
export const isNamedPage = (path: string) => /^\/((options|boms|proposals|drawings|invoices|review|p|i|d)\/[^/]|library\/items\/|rooms\/[^/]+\/survey)/.test(path);

/** Tell analytics the address is about to change (router.ts). */
export const leavingFor = (to: string) => beforePage(to.replace(/[?#].*$/, ""));

/** Names the browser tab after the file it shows, as "Boardroom A · Flowmap", without analytics seeing the name. */
export function nameFileTab(name: string, kind = screenName(location.pathname)) {
  // "Lobby BOM" already says what it is.
  const said = name.toLowerCase().includes(kind.toLowerCase());
  if (isNamedPage(location.pathname)) nameTab(`${name} · ${said ? "RiggStudio" : kind}`);
}

export function startAnalytics() {
  initAnalytics({
    app: "web",
    named: isNamedPage,
    gaId: import.meta.env.VITE_GA_ID as string | undefined,
    clarityId: import.meta.env.VITE_CLARITY_ID as string | undefined,
  });
}

/** Readable names for the app's screens, as GA page titles. */
export function screenName(path: string): string {
  const p = normalizePath(path);
  const named: Record<string, string> = {
    "/": "Recent",
    "/projects": "Projects",
    "/favorites": "Favorites",
    "/search": "Search",
    "/trash": "Recently Deleted",
    "/shared": "Shared with me",
    "/team": "Team",
    "/billing": "Plan and billing",
    "/feedback": "Send feedback",
    "/admin": "Admin",
    "/join": "Join team",
    "/oauth/authorize": "Sign in with Rigg",
    "/login": "Log in",
    "/projects/:id": "Project",
    "/rooms/:id/survey": "Sketch",
    "/boms/:id": "BOM",
    "/proposals/:id": "Proposal",
    "/drawings/:id": "Drawing package",
    "/library/items/:id": "Catalog item",
    "/library/tiers": "Catalog tiers",
    "/library/device-types": "Catalog device types",
    "/invoices": "Invoices",
    "/invoices/:id": "Invoice",
    "/d/:id": "Shared drawing package",
    "/p/:id": "Client proposal",
    "/c/:id": "Client choice",
    "/i/:id": "Client invoice",
    "/options/:id": "Flowmap",
    "/options/:id/bom": "BOM",
    "/options/:id/bom/:id": "BOM",
    "/options/:id/cables": "Cables",
    "/options/:id/sketch": "Flowmap (site)",
    "/review/:id": "Client review",
    "/privacy": "Privacy",
    "/terms": "Terms",
    "/refunds": "Refunds",
    "/dpa": "DPA",
    "/subprocessors": "Subprocessors",
    "/delete-account": "Delete account",
    "/checkout": "Checkout",
    "/pay": "Pay invoice",
    "/forgot": "Forgot password",
    "/reset": "Reset password",
    "/verify": "Verify email",
    "/desktop-auth": "Mac app sign-in",
  };
  return named[p] ?? p;
}

let lastPage = "";
/** One page view per screen change (query strings left out). `screen` overrides the name, e.g. "Sign up". */
export function pageView(path: string, screen?: string) {
  const key = `${path}|${screen ?? ""}`;
  if (key === lastPage) return;
  lastPage = key;
  const title = `${screen ?? screenName(path)} · RiggStudio`;
  if (typeof document !== "undefined") document.title = title;
  trackPage(path, title, { screen: screen ?? screenName(path) });
}

let identified = "";
/** Sets (or clears) who is signed in, with traits to segment by. */
export function identifySession(s: Session | null) {
  const key = s ? `${s.user.id}/${s.team.id}/${s.role}` : "";
  if (key === identified) return;
  identified = key;
  setErrorUser(s?.user.id ?? null);
  if (!s) return identify(null);
  identify(s.user.id, {
    team_role: s.role,
    teams: s.teams.length,
    staff: s.staff === true,
    email_verified: s.user.emailVerified !== false,
  });
}

// --------------------------------------------------------------- API events

type Mapper = (args: unknown[], result: unknown) => [string, Params?] | null | void;
const a = <T>(args: unknown[], i: number) => args[i] as T;

/** Sends one event per design doc per page load: saves are frequent (every edit). */
const edited = new Set<string>();
const firstEdit = (kind: string, id: unknown): [string, Params] | null => {
  const key = `${kind}:${String(id)}`;
  if (edited.has(key)) return null;
  edited.add(key);
  return ["design_edit", { item_kind: kind }];
};

/** Search terms without anything that looks like an email. */
const term = (q: unknown) => (typeof q === "string" ? q.trim().slice(0, 60) : "");

/**
 * Which API calls become events, and with what. GA's recommended names where
 * one fits (sign_up, login, search, share, begin_checkout, join_group).
 */
export const API_EVENTS: Record<string, Mapper> = {
  // Accounts
  signUp: (args) => ["sign_up", { method: "email", invited: Boolean(a<{ inviteCode?: string }>(args, 0)?.inviteCode) }],
  logIn: () => ["login", { method: "email" }],
  logOut: () => ["logout"],
  forgotPassword: () => ["password_reset_request"],
  resetPassword: () => ["password_reset"],
  verifyEmail: () => ["email_verified"],
  resendVerification: () => ["verification_resend"],
  saveOnboarding: (args) => {
    const x = a<Record<string, string | boolean | undefined>>(args, 0) ?? {};
    return [x.skipped ? "onboarding_skip" : "onboarding_complete", { team_size: x.teamSize as string, organization: x.organization as string, explore: x.explore as string, room_type: x.roomType as string }];
  },
  // Teams
  acceptInvite: () => ["join_group", { group_type: "team" }],
  switchTeam: () => ["team_switch"],
  createInvite: (args) => ["team_invite", { role: a<{ role?: string }>(args, 0)?.role ?? "member", by_email: Boolean(a<{ email?: string }>(args, 0)?.email) }],
  revokeInvite: () => ["team_invite_revoke"],
  setRole: (args) => ["team_role_change", { role: a<string>(args, 1) }],
  removeMember: () => ["team_member_remove"],
  renameTeam: () => ["team_rename"],
  updateTeamSettings: (args) => ["team_settings_update", { fields: Object.keys(a<object>(args, 0) ?? {}).join(",") }],
  transferProject: () => ["project_transfer"],
  // Billing
  billing: (_args, r) => {
    const b = r as { plan?: string; effective?: string; interval?: string | null; seats?: number } | undefined;
    if (b?.effective) setTraits({ plan: b.effective, billing_interval: b.interval ?? undefined, seats: b.seats });
  },
  startCheckout: (args) => ["begin_checkout", { plan: a<string>(args, 0), interval: a<string>(args, 1) }],
  changePlan: (args) => ["plan_change", { plan: a<string>(args, 0), interval: a<string>(args, 1) }],
  billingPortal: () => ["billing_portal_open"],
  // Integrations
  answerAgentSignIn: (args) => [a<boolean>(args, 2) ? "agent_allow" : "agent_refuse"],
  disconnectAgent: () => ["agent_disconnect"],
  createApiKey: () => ["api_key_create"],
  revokeApiKey: () => ["api_key_revoke"],
  createWebhook: (args) => ["webhook_create", { events: (a<{ events?: string[] }>(args, 0)?.events ?? []).length }],
  deleteWebhook: () => ["webhook_delete"],
  testWebhook: () => ["webhook_test"],
  // Files
  search: (args, r) => ["search", { search_term: term(args[0]), results: countResults(r) }],
  star: (args) => [a<boolean>(args, 2) ? "favorite_add" : "favorite_remove", { item_kind: a<string>(args, 0) }],
  moveToTrash: (args) => ["item_trash", { item_kind: a<string>(args, 0) }],
  restore: (args) => ["item_restore", { item_kind: a<string>(args, 0) }],
  duplicate: (args) => ["item_duplicate", { item_kind: a<string>(args, 0) }],
  removeRecent: () => ["recent_remove"],
  renameProject: () => ["item_rename", { item_kind: "project" }],
  renameRoom: () => ["item_rename", { item_kind: "room" }],
  renameSketch: () => ["item_rename", { item_kind: "survey" }],
  renameOption: () => ["item_rename", { item_kind: "option" }],
  exported: (args) => ["export", { item_kind: a<string>(args, 0), format: a<string>(args, 2), what: a<string>(args, 3) }],
  startAdvancedExport: (args) => ["export", { item_kind: a<string>(args, 0), format: a<string>(args, 2), what: a<string>(args, 3) }],
  bomCsv: () => ["export", { item_kind: "option", format: "csv", what: "bom" }],
  // Projects, rooms, flowmaps
  createProject: (args) => ["project_create", { has_client: Boolean(a<{ client?: string }>(args, 0)?.client) }],
  addSampleProject: () => ["sample_project_add"],
  coverUpload: () => ["project_cover_upload"],
  setCover: (args) => ["project_cover_set", { reset: a<string | null>(args, 1) === null }],
  setProjectPricing: () => ["project_pricing_set"],
  createRoom: () => ["room_create", { from: "blank" }],
  roomFromTemplate: (args) => ["room_create", { from: "template", template: a<string>(args, 1) }],
  saveRoomAsTemplate: () => ["template_save"],
  deleteTemplate: () => ["template_delete"],
  planUpload: () => ["floor_plan_upload"],
  saveSurvey: (args) => firstEdit("survey", args[0]),
  setSurveyStatus: (args) => ["survey_status", { status: a<string>(args, 1) }],
  createOption: (args) => ["flowmap_create", { from: a<{ templateId?: string }>(args, 1)?.templateId ?? "sketch" }],
  saveDesign: (args) => firstEdit("option", args[0]),
  setOptionStatus: (args) => ["flowmap_status", { status: a<string>(args, 1) }],
  markReviewed: () => ["sketch_changes_reviewed"],
  saveLibraryItem: () => ["library_item_save"],
  deleteLibraryItem: () => ["library_item_delete"],
  reviewLibraryUpdate: (args) => ["library_update_review", { changes: a<{ attributes?: unknown[] }>(args, 1)?.attributes?.length ?? 0 }],
  takeFromCatalog: () => ["catalog_product_add"],
  setCatalogSharing: (args) => ["catalog_sharing", { on: Boolean(a<{ on?: boolean }>(args, 0)?.on) }],
  // Sharing and approval
  setGeneralAccess: (args) => ["share_access_change", { access: a<string>(args, 1), role: a<string>(args, 2) }],
  inviteToProject: (args) => ["share", { method: "email", content_type: "project", people: a<string[]>(args, 1)?.length ?? 0, role: a<string>(args, 2) }],
  setProjectMemberRole: (args) => ["share_role_change", { role: a<string>(args, 2) }],
  removeProjectMember: () => ["share_remove"],
  createApprovalLink: (args) => ["approval_request", { emailed: Boolean(a<{ send?: boolean }>(args, 1)?.send) }],
  revokeApprovalLink: () => ["approval_link_revoke"],
  decide: (args) => ["approval_decision", { decision: a<{ decision?: string }>(args, 1)?.decision }],
};

function countResults(r: unknown): number | undefined {
  if (!r || typeof r !== "object") return undefined;
  let n = 0;
  for (const v of Object.values(r)) if (Array.isArray(v)) n += v.length;
  return n;
}

/** The API client, sending an event after each successful call listed in API_EVENTS. */
export function withTracking(api: Api, events: Record<string, Mapper> = API_EVENTS, send: (name: string, params?: Params) => void = track): Api {
  return new Proxy(api, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      const map = typeof prop === "string" ? events[prop] : undefined;
      if (!map || typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const out = (value as (...x: unknown[]) => unknown)(...args);
        const emit = (result: unknown) => {
          try {
            const ev = map(args, result);
            if (ev) send(ev[0], ev[1]);
          } catch {
            // Analytics never breaks the app.
          }
        };
        if (out instanceof Promise) out.then(emit, () => undefined);
        else emit(out);
        return out;
      };
    },
  });
}

/** Paddle's checkout.completed event → GA purchase (value in the checkout's currency). */
export function trackPurchase(data: unknown) {
  const d = (data ?? {}) as { transaction_id?: string; currency_code?: string; totals?: { total?: number | string }; items?: { price_name?: string; product?: { name?: string }; quantity?: number }[] };
  const total = Number(d.totals?.total);
  track("purchase", {
    transaction_id: d.transaction_id,
    currency: d.currency_code,
    value: Number.isFinite(total) ? total : undefined,
    item: d.items?.[0]?.product?.name ?? d.items?.[0]?.price_name,
    quantity: d.items?.[0]?.quantity,
  });
}
