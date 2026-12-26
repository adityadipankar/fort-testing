import type { ChoiceChange, ChoiceOffer, ChoicePicks, Money, NotificationPrefs, NotificationReason, PageFooter, PageHeader, PricedSnapshot, RoomType, SeatRights, SeenId } from "@signal/core";
import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type {
  OptionStatus,
  OnboardingAnswers,
  Product,
  ProductCategory,
  Pricing,
  ProjectPricing,
  RoomDesign,
  TeamPricing,
  RoomTemplateContent,
  IssuePurpose,
  PackageContent,
  PackageDoc,
  ProposalDoc,
  SheetSize,
  SheetSpot,
  BomSheetDoc,
  SurveyStatus,
  BillingSchedule,
  BillTo,
  CatalogFacts,
  CatalogStatus,
  CatalogFactField,
  CompanyDetails,
  InvoiceLine,
  InvoiceSettings,
  InvoiceState,
  PaymentMethod,
} from "@signal/core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

/** Catalog. The full product (ports, price…) lives in `data`; key fields are columns for search. */
export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    sku: text("sku").notNull().unique(),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    category: text("category").$type<ProductCategory>().notNull(),
    data: jsonb("data").$type<Product>().notNull(),
    ...timestamps,
  },
  (t) => [index("products_category_idx").on(t.category)],
);

// ------------------------------------------------------------- accounts

export type TeamRole = "owner" | "admin" | "member";
/** A team member's seat: editors (paid) change designs; viewers (free) open and comment. */
export type TeamSeat = "editor" | "viewer";

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** Stored lower-case; unique. */
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    /** scrypt hash: `scrypt$N$r$p$salt$hash` (base64); "" when the account has no password (Google or Apple only). */
    passwordHash: text("password_hash").notNull(),
    /** Google account id (OpenID `sub`) once the user has signed in with Google. */
    googleId: text("google_id"),
    /** Apple account id (the identity token's `sub`) once the user has signed in with Apple. */
    appleId: text("apple_id"),
    /** When the user proved they own the email (link in an email, or Google). Null until then. */
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    /** Answers to the questions asked once after sign-up (team size, organisation, what to explore first). */
    onboarding: jsonb("onboarding").$type<OnboardingAnswers>(),
    /** When they finished or skipped those questions. Null = ask on next visit to RiggStudio. */
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    /** When the welcome email went out (once, after sign-up). Null = not yet. */
    welcomeSentAt: timestamp("welcome_sent_at", { withTimezone: true }),
    /** The guided tours RiggStudio has shown them (each shows by itself once; the ? menu replays it). */
    toursSeen: jsonb("tours_seen").$type<SeenId[]>().notNull().default([]),
    /** Profile picture in the media store (avatars/<userId>/…), or a built-in one (preset:<id>, core DEFAULT_AVATARS). Null = initials. */
    avatarKey: text("avatar_key"),
    /** Settings > Notifications. Missing keys take the defaults in @signal/core (notifications.ts). */
    notificationPrefs: jsonb("notification_prefs").$type<Partial<NotificationPrefs>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email), uniqueIndex("users_google_id_idx").on(t.googleId), uniqueIndex("users_apple_id_idx").on(t.appleId)],
);

/** A company or group whose members share projects. */
export const teams = pgTable("teams", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Team-wide preferences, e.g. the cable ID pattern. See TeamSettings. */
  settings: jsonb("settings").$type<TeamSettings>().notNull().default({}),
  /** Consent to share product facts with the Rigg catalog (core sharedCatalog.ts); null = off. A column, so saving other settings can never bring a withdrawn consent back. */
  catalogSharing: jsonb("catalog_sharing").$type<CatalogSharing>(),
  /** The team's logo in media storage (teams/<id>/logo-…); shown on its proposals. Null for none. */
  logoKey: text("logo_key"),
  /** The number the team's next sent invoice gets; taken and bumped in one statement so there are no gaps or repeats. */
  invoiceNextNumber: integer("invoice_next_number").notNull().default(1),
  // Billing (Paddle). A team with no subscription is on the Free plan.
  /** What the team pays for: "free" | "pro" | "team". See effectivePlan in core for what it gets. */
  plan: text("plan").notNull().default("free"),
  /** Paddle subscription status: active, trialing, past_due, paused, canceled; null without one. */
  billingStatus: text("billing_status"),
  billingInterval: text("billing_interval"),
  /** Editors paid for (the subscription's quantity). */
  seats: integer("seats").notNull().default(0),
  paddleCustomerId: text("paddle_customer_id"),
  paddleSubscriptionId: text("paddle_subscription_id"),
  /** End of the period paid for; when a cancellation is scheduled, the day it takes effect. */
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  cancelAt: timestamp("cancel_at", { withTimezone: true }),
  /** End of the team's free Pro trial (no card; see TRIAL_DAYS in core). Null = no trial. */
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  /** When the "trial ends soon" email went out (null = not yet). */
  trialReminderSentAt: timestamp("trial_reminder_sent_at", { withTimezone: true }),
  /** occurred_at of the last Paddle event applied, so late, out-of-order events are ignored. */
  billingUpdatedAt: timestamp("billing_updated_at", { withTimezone: true }),
  ...timestamps,
});

/** Paddle events already handled (Paddle may deliver one more than once). */
export const billingEvents = pgTable("billing_events", {
  id: text("id").primaryKey(), // Paddle event_id
  type: text("type").notNull(),
  teamId: text("team_id"),
  ...timestamps,
});

/** Team-wide preferences. Every field is optional; missing ones use the app's defaults. */
export interface TeamSettings extends TeamPricing {
  /** How new cables are numbered, `#` = the number: "C-###" gives C-001, C-002… */
  cableIdPattern?: string;
  /** Security: only people with an email at one of these domains can join (e.g. ["acme.com"]). Missing = anyone with an invite. */
  allowedDomains?: string[];
  /** Security: false turns "Anyone with the link" off for every project in the team. Missing = allowed. */
  linkSharing?: boolean;
  /** Legal name, address, contacts and tax number: printed beside the logo on proposals and invoices. */
  company?: CompanyDetails;
  /** Invoice numbering, terms, payment instructions, accounting export codes. */
  invoicing?: InvoiceSettings;
  /** Family name of an uploaded team font used on proposals and invoices; unset = Merriweather Sans. */
  documentFont?: string;
  /** The header and footer new proposals start with; unset, the app's own. */
  proposalHeader?: PageHeader;
  proposalFooter?: PageFooter;
  /** The sheet size new drawing packages start with; unset, A3. */
  drawingPaper?: SheetSize;
}

/** A team's consent to share product facts: when, by whom, and the wording they agreed to. */
export interface CatalogSharing {
  since: string;
  /** User id. */
  by: string;
  terms: string;
}

export const teamMembers = pgTable(
  "team_members",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<TeamRole>().notNull().default("member"),
    /** Editor (billed) or viewer (free). Owners and admins always have an editor seat. */
    seat: text("seat").$type<TeamSeat>().notNull().default("editor"),
    /**
     * What they may do with each kind of file (seat type: Design, Finance…).
     * Null = follow the seat: editor edits everything, viewer views everything.
     * `seat` is kept in step: editor when any right is "edit" (a paid seat).
     */
    rights: jsonb("rights").$type<SeatRights>(),
    /** A viewer asked an admin for an editor seat (null = no open request). */
    seatRequestedAt: timestamp("seat_requested_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("team_members_user_idx").on(t.userId),
  ],
);

/**
 * One-time links sent by email: password reset and email verification.
 * Only a SHA-256 of the token is stored; a token works once.
 */
export type EmailTokenKind = "reset" | "verify";
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<EmailTokenKind>().notNull(),
    /** The address the link was sent to; the link stops working if the account's email changes. */
    email: text("email").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("email_tokens_user_idx").on(t.userId)],
);

/**
 * One-time codes that hand a Google sign-in back to the mobile app. The app
 * proves it started the sign-in with a PKCE-style verifier, so a code caught
 * by another app on the device is useless. Valid for a few minutes.
 */
export const loginCodes = pgTable("login_codes", {
  id: text("id").primaryKey(), // sha256(code), hex
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  teamId: text("team_id")
    .notNull()
    .references(() => teams.id, { onDelete: "cascade" }),
  /** base64url(sha256(verifier)) sent by the app when it started the sign-in. */
  challenge: text("challenge").notNull(),
  newTeam: boolean("new_team").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps,
});

/** Signed-in sessions. Only a SHA-256 of the token is stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The team the session is working in. */
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent").notNull().default(""),
    /** Where it was last used from (Settings > Security). */
    ip: text("ip").notNull().default(""),
    /** "City, Country" from the edge's geo headers, when it sends them. */
    location: text("location").notNull().default(""),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Invitation links to join a team. Only a SHA-256 of the code is stored. */
export const invites = pgTable(
  "invites",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    role: text("role").$type<TeamRole>().notNull().default("member"),
    /** The seat the person gets on joining. */
    seat: text("seat").$type<TeamSeat>().notNull().default("editor"),
    /** The seat type's rights they get on joining (null = follow the seat). */
    rights: jsonb("rights").$type<SeatRights>(),
    /** Optional: who it is for (shown in the team page; any email may accept). */
    email: text("email").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: text("accepted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("invites_code_idx").on(t.codeHash),
    index("invites_team_idx").on(t.teamId),
  ],
);

// ------------------------------------------------------------- projects

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    /** Owning team; only its members can see the project. Null for legacy rows (hidden). */
    teamId: text("team_id").references(() => teams.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Frankfurt HQ Refit"
    client: text("client").notNull().default(""),
    site: text("site").notNull().default(""), // "North Building · Level 4"
    description: text("description").notNull().default(""),
    /** Storage key of an uploaded cover image; null shows the latest flowmap instead. */
    coverImage: text("cover_image"),
    /** The project's currency and taxes; {} follows the team's. See ProjectPricing. */
    pricing: jsonb("pricing").$type<ProjectPricing>().notNull().default({}),
    /**
     * Who has access besides the people invited: "team" = anyone in the
     * owning team, "link" = also anyone signed in who opens its link,
     * "invited" = only invited people (and the team's owners and admins).
     */
    generalAccess: text("general_access").$type<GeneralAccess>().notNull().default("team"),
    /** What general access allows: view or edit. */
    generalRole: text("general_role").$type<ProjectRole>().notNull().default("edit"),
    /**
     * The person who owns the project: whoever made it, until it is handed to
     * someone else. They can always edit it. Team owners and admins can hand
     * it over; when its owner leaves the team it passes to someone who stays.
     */
    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    /** When it went to the Trash (null when it isn't there). Purged for good 30 days later. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("projects_team_idx").on(t.teamId)],
);

export type ProjectRole = "view" | "edit";
export type GeneralAccess = "invited" | "team" | "link";

/**
 * People invited to a project by email, inside or outside its team. An
 * invite works for the account with that (confirmed) email, including one
 * made later.
 */
export const projectMembers = pgTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Lower-case. */
    email: text("email").notNull(),
    role: text("role").$type<ProjectRole>().notNull().default("view"),
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.projectId, t.email] }), index("project_members_email_idx").on(t.email)],
);

/**
 * People who opened a project through its link while it was shared with
 * anyone who has the link. It lists the project under their "Shared with me";
 * the access itself lasts only while link sharing is on.
 */
export const projectLinkVisits = pgTable(
  "project_link_visits",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("project_link_visits_user_idx").on(t.userId)],
);

export const rooms = pgTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // "Conference Room 4.02"
    code: text("code").notNull().default(""), // "CR-402"
    /** What kind of place it is: "room", "stage", "venue", "outdoor"… (ROOM_TYPES in core). */
    type: text("type").$type<RoomType>().notNull().default("room"),
    /** The room's sketch, named from the project's initials and a serial: "FHR Sketch 01". Editable. */
    sketchName: text("sketch_name").notNull().default(""),
    description: text("description").notNull().default(""),
    /** The site survey drawn on mobile: sketch, areas, objects and media. */
    survey: jsonb("survey").$type<RoomDesign>().notNull(),
    surveyVersion: integer("survey_version").notNull().default(1),
    surveyStatus: text("survey_status")
      .$type<SurveyStatus>()
      .notNull()
      .default("surveying"),
    surveyedBy: text("surveyed_by").notNull().default(""),
    assignedTo: text("assigned_to").notNull().default(""),
    surveySubmittedAt: timestamp("survey_submitted_at", { withTimezone: true }),
    /** The latest submitted sketch version (v1, v2…), 0 while the sketch has never been submitted. */
    sketchRev: integer("sketch_rev").notNull().default(0),
    /** When it went to the Trash (null when it isn't there). Purged for good 30 days later. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("rooms_project_idx").on(t.projectId)],
);

/**
 * A submitted version of a room's sketch, frozen as it was submitted. Each
 * Submit that changed the sketch adds the next one (v1, v2…); flowmaps record
 * the version they were based on, and never change when a newer one arrives.
 */
export const sketchRevisions = pgTable(
  "sketch_revisions",
  {
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    rev: integer("rev").notNull(),
    survey: jsonb("survey").$type<RoomDesign>().notNull(),
    submittedBy: text("submitted_by").notNull().default(""),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.rev] })],
);

/**
 * One design option for a room ("Option A · Standard"): a signal flow map
 * derived from the room's survey. Documents are saved whole with an
 * optimistic-lock version, so offline clients sync one document at a time.
 */
export const roomOptions = pgTable(
  "room_options",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status").$type<OptionStatus>().notNull().default("mapping"),
    version: integer("version").notNull().default(1),
    design: jsonb("design").$type<RoomDesign>().notNull(),
    /** The sketch version this flowmap started from (null: from a sketch that was never submitted). */
    basedOnRev: integer("based_on_rev"),
    /** When the design itself was last saved, and by whom (`updatedAt` also moves on a rename or a status change). */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedBy: text("edited_by").notNull().default(""),
    /** When it went to the Trash (null when it isn't there). Purged for good 30 days later. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("room_options_room_idx").on(t.roomId)],
);

/**
 * Why a flowmap version was kept: by itself while people work ("auto"),
 * because someone saved it ("saved"), as it was sent to the client ("sent"),
 * or as it was just before an older one was restored ("before_restore").
 */
export type FlowmapVersionReason = "auto" | "saved" | "sent" | "before_restore";

/**
 * A flowmap's version history: the whole design at moments worth going back
 * to (versions.ts says when), without its comments, which belong to the
 * flowmap and not to a version. A name makes it a named version.
 */
export const flowmapVersions = pgTable(
  "flowmap_versions",
  {
    id: text("id").primaryKey(),
    optionId: text("option_id")
      .notNull()
      .references(() => roomOptions.id, { onDelete: "cascade" }),
    /** The flowmap's save number (room_options.version) this is a copy of. */
    version: integer("version").notNull(),
    name: text("name").notNull().default(""),
    description: text("description").notNull().default(""),
    reason: text("reason").$type<FlowmapVersionReason>().notNull().default("auto"),
    design: jsonb("design").$type<RoomDesign>().notNull(),
    /** The sketch version the flowmap was based on then. */
    basedOnRev: integer("based_on_rev"),
    /** Who last changed the design before it was kept. */
    editedBy: text("edited_by").notNull().default(""),
    /** When the design was as kept here: its last save, not when the copy was made. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("flowmap_versions_option_idx").on(t.optionId, t.at)],
);

/**
 * What a client approval link shows, copied when the link is made, so the
 * client reviews exactly that version whatever the team does afterwards.
 */
export interface ApprovalSnapshot {
  team: { name: string };
  preparedBy: string;
  project: { name: string; client: string; site: string; description: string };
  room: { name: string; code: string; description: string; sketchRev: number; survey: RoomDesign };
  flowmap: { name: string; status: OptionStatus; version: number; design: RoomDesign };
  /** Products of the retired built-in catalog that this design still points at. */
  catalog: Product[];
  /** The currency and taxes the BOM was sent with. Missing on links made before currencies. */
  pricing?: Pricing;
}

export type ApprovalDecision = "approved" | "changes_requested";

/**
 * A link a team sends to its client to review one version of a flowmap and
 * approve it or ask for changes, without an account. The token is the secret
 * in the link. One decision per link; a new version needs a new link.
 */
export const approvalLinks = pgTable(
  "approval_links",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    optionId: text("option_id")
      .notNull()
      .references(() => roomOptions.id, { onDelete: "cascade" }),
    /** The flowmap version the link shows; approving needs the flowmap to still be at it. */
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<ApprovalSnapshot>().notNull(),
    /** Who the team meant it for (optional; whoever decides gives their own name and email). */
    clientName: text("client_name").notNull().default(""),
    clientEmail: text("client_email").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull().default(""),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    decision: text("decision").$type<ApprovalDecision>(),
    decidedName: text("decided_name").notNull().default(""),
    decidedEmail: text("decided_email").notNull().default(""),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedIp: text("decided_ip").notNull().default(""),
    decidedUserAgent: text("decided_user_agent").notNull().default(""),
    comment: text("comment").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("approval_links_token_idx").on(t.token), index("approval_links_option_idx").on(t.optionId)],
);

export const projectsRelations = relations(projects, ({ many }) => ({
  rooms: many(rooms),
}));
export const roomsRelations = relations(rooms, ({ one, many }) => ({
  project: one(projects, {
    fields: [rooms.projectId],
    references: [projects.id],
  }),
  options: many(roomOptions),
}));
export const roomOptionsRelations = relations(roomOptions, ({ one }) => ({
  room: one(rooms, { fields: [roomOptions.roomId], references: [rooms.id] }),
}));

// ------------------------------------------------------------- per-user

/** What a person can open or star from the dashboard. "survey" is a room's site survey (by room id). */
export type UserItemKind = "project" | "survey" | "option";

/**
 * One person's marks on a project or file: when they last opened it (the
 * dashboard's Recent list) and whether they starred it (Favorites). Private
 * to that person; teammates each have their own.
 */
export const userItems = pgTable(
  "user_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<UserItemKind>().notNull(),
    itemId: text("item_id").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    starredAt: timestamp("starred_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.itemId] })],
);

// ------------------------------------------------------------- team library

/**
 * A team's private library of devices, racks and cables: products the team
 * typed in once and reuses in later designs. Picking one copies it into the
 * design, so editing or deleting a library item never changes a design.
 * The full product (ports, price…) lives in `data`.
 */
export const libraryItems = pgTable(
  "library_items",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    category: text("category").$type<ProductCategory>().notNull(),
    data: jsonb("data").$type<Product>().notNull(),
    /** An admin keeps this item out of the Rigg catalog, even while the team shares. */
    keepPrivate: boolean("keep_private").notNull().default(false),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("library_items_team_idx").on(t.teamId)],
);

/**
 * A flowmap's copy of a library item that was edited since: `before` is the
 * item as this flowmap last reviewed it (libraryUpdates.ts).
 */
export const libraryUpdates = pgTable(
  "library_updates",
  {
    optionId: text("option_id")
      .notNull()
      .references(() => roomOptions.id, { onDelete: "cascade" }),
    /** The copy's key in the design's products. */
    productId: text("product_id").notNull(),
    itemId: text("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    before: jsonb("before").$type<Product>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.optionId, t.productId] }), index("library_updates_item_idx").on(t.itemId)],
);

// ------------------------------------------------------------- the Rigg catalog

/**
 * The facts each sharing team gives for its own items. Never shown to other
 * teams as such: `catalog_products` is what they see. A row goes when its
 * item, its team or the team's consent does.
 */
export const catalogContributions = pgTable(
  "catalog_contributions",
  {
    itemId: text("item_id")
      .primaryKey()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** Which product it is (core catalogKey). */
    key: text("key").notNull(),
    facts: jsonb("facts").$type<CatalogFacts>().notNull(),
    ...timestamps,
  },
  (t) => [index("catalog_contributions_key_idx").on(t.key), index("catalog_contributions_team_idx").on(t.teamId)],
);

/** The Rigg catalog: one row per product, worked out from the contributions (core mergeCatalogFacts). Holds no team. */
export const catalogProducts = pgTable("catalog_products", {
  /** Made from the key, so a product that leaves and comes back keeps its id. */
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  category: text("category").$type<ProductCategory>().notNull(),
  facts: jsonb("facts").$type<CatalogFacts>().notNull(),
  status: text("status").$type<CatalogStatus>().notNull(),
  unconfirmed: jsonb("unconfirmed").$type<CatalogFactField[]>().notNull(),
  differs: jsonb("differs").$type<CatalogFactField[]>().notNull(),
  /** Lowercase text searches look in. */
  search: text("search").notNull(),
  ...timestamps,
});

/**
 * Facts a team took from the catalog, so they aren't counted again as that
 * team's own word (core ownCatalogFacts). Kept per product, not per item: it
 * still holds when the item is deleted and saved again.
 */
export const catalogTakes = pgTable(
  "catalog_takes",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    facts: jsonb("facts").$type<CatalogFacts>().notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.teamId, t.key] })],
);

// ------------------------------------------------------------- room templates

/**
 * A team's saved room setups: a room's sketch and flowmaps (with their BOMs),
 * saved once and used to start new rooms in any of the team's projects.
 * A new room gets copies, so changing or deleting a template never changes a
 * room. What belongs to the original site (photos, floor plan, comments) is
 * left out when it is saved. The content lives in `data`.
 */
export const roomTemplates = pgTable(
  "room_templates",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<RoomTemplateContent>().notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("room_templates_team_idx").on(t.teamId)],
);

// ------------------------------------------------------------- proposals

/**
 * Proposals: a project-level document drawn as a PDF, collecting sketches,
 * flowmaps and BOMs from any of the project's rooms with the team's own text
 * pages, a cover and contents (core ProposalDoc). What they show stays live.
 */
export const proposals = pgTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    doc: jsonb("doc").$type<ProposalDoc>().notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("proposals_project_idx").on(t.projectId)],
);

/**
 * Drawing packages: a project-level document of numbered sheets for the people
 * who build the rooms (core PackageDoc). Its sheets stay live; an issue keeps a
 * copy of them.
 */
export const drawingPackages = pgTable(
  "drawing_packages",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    doc: jsonb("doc").$type<PackageDoc>().notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("drawing_packages_project_idx").on(t.projectId)],
);

/**
 * A version of a drawing package someone named, with everything its sheets
 * showed then. Until 2026-12-26 these were made by issuing the package, so
 * older rows have a purpose instead of a name (core versionName).
 */
export const drawingPackageIssues = pgTable(
  "drawing_package_issues",
  {
    id: text("id").primaryKey(),
    packageId: text("package_id")
      .notNull()
      .references(() => drawingPackages.id, { onDelete: "cascade" }),
    rev: text("rev").notNull(),
    /** YYYY-MM-DD, as typed. */
    date: text("date").notNull(),
    name: text("name").notNull().default(""),
    purpose: text("purpose").$type<IssuePurpose>(),
    description: text("description").notNull().default(""),
    by: text("by").notNull().default(""),
    content: jsonb("content").$type<PackageContent>().notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("drawing_package_issues_rev_idx").on(t.packageId, t.rev)],
);

/**
 * Who a drawing package is shared with outside the team, by email. They read
 * its sheets as they are now and comment on them, and nothing else. Deleting a
 * row takes the access away at once, whoever is signed in.
 */
export const packageShares = pgTable(
  "package_shares",
  {
    id: text("id").primaryKey(),
    packageId: text("package_id")
      .notNull()
      .references(() => drawingPackages.id, { onDelete: "cascade" }),
    /** Lower case. */
    email: text("email").notNull(),
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("package_shares_email_idx").on(t.packageId, t.email)],
);

/**
 * People who only read shared drawing packages: a confirmed email and a name.
 * They are not users. They have no team, take no seat, and their sessions open
 * nothing but the packages shared with their email.
 */
export const packageGuests = pgTable("package_guests", {
  id: text("id").primaryKey(), // gst_…
  email: text("email").notNull().unique(),
  /** Asked for the first time they sign in. */
  name: text("name").notNull().default(""),
  ...timestamps,
});

export const guestSessions = pgTable(
  "guest_sessions",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    guestId: text("guest_id")
      .notNull()
      .references(() => packageGuests.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("guest_sessions_guest_idx").on(t.guestId)],
);

/**
 * A sign-in email to a guest: a link and a short code, either of which works
 * once and uses up the other. Only hashes are stored. Too many wrong codes
 * turn off the code, never the link.
 */
export const guestSignIns = pgTable(
  "guest_sign_ins",
  {
    id: text("id").primaryKey(), // sha256(token), hex
    packageId: text("package_id")
      .notNull()
      .references(() => drawingPackages.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    kind: text("kind").$type<"invite" | "request">().notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("guest_sign_ins_email_idx").on(t.packageId, t.email)],
);

/**
 * Comments on a drawing package's sheets, one row each, so that the team and
 * its clients never overwrite one another. A thread's first comment is pinned
 * to a spot on a sheet; replies name it as their parent.
 */
export const packageComments = pgTable(
  "package_comments",
  {
    id: text("id").primaryKey(),
    packageId: text("package_id")
      .notNull()
      .references(() => drawingPackages.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnyPgColumn => packageComments.id, { onDelete: "cascade" }),
    /** A user, or a guest (gst_…). */
    authorId: text("author_id").notNull(),
    authorName: text("author_name").notNull(),
    text: text("text").notNull(),
    mentions: jsonb("mentions").$type<string[]>().notNull().default([]),
    /** On a thread's first comment. */
    spot: jsonb("spot").$type<SheetSpot>(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("package_comments_package_idx").on(t.packageId, t.createdAt), index("package_comments_author_idx").on(t.authorId)],
);

/**
 * A link a team sends its client to read a proposal and accept it, without an
 * account. The token is the secret in the link. A proposal has at most one
 * link that isn't revoked; the proposal stays live, so the client always sees
 * the latest. Accepting records who, when and from where.
 */
export const proposalLinks = pgTable(
  "proposal_links",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull().default(""),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    acceptedName: text("accepted_name").notNull().default(""),
    acceptedEmail: text("accepted_email").notNull().default(""),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedIp: text("accepted_ip").notNull().default(""),
    acceptedUserAgent: text("accepted_user_agent").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("proposal_links_token_idx").on(t.token), index("proposal_links_proposal_idx").on(t.proposalId)],
);

/**
 * What a team has used of a monthly plan allowance, one row per team and
 * calendar month (UTC, "2026-12"). Counted when the thing is made and never
 * given back on delete, so deleting and recreating doesn't reset it; a new
 * month is a new row, which is the reset.
 */
export const teamMonthlyUsage = pgTable(
  "team_monthly_usage",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    proposals: integer("proposals").notNull().default(0),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.teamId, t.month] })],
);

/**
 * A client's signed acceptance of a proposal by its link: who (name, initials,
 * typed signature, email), the terms they accepted, from where and when, a
 * hash of the proposal as it was drawn for them, and its priced lines then.
 * The latest is the baseline a change order compares with; earlier ones stay
 * as the history.
 */
export const proposalAcceptances = pgTable(
  "proposal_acceptances",
  {
    id: text("id").primaryKey(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    linkId: text("link_id").references(() => proposalLinks.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    initials: text("initials").notNull().default(""),
    email: text("email").notNull().default(""),
    signature: text("signature").notNull().default(""),
    /** The terms as the client read them, as plain text. */
    terms: text("terms").notNull().default(""),
    /** The proposal's last valid day when accepted (YYYY-MM-DD), or "". */
    validUntil: text("valid_until").notNull().default(""),
    ip: text("ip").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    /** SHA-256 of the proposal's HTML as the client saw it. */
    htmlHash: text("html_hash").notNull(),
    /** The priced lines and totals (core PricedSnapshot). */
    snapshot: jsonb("snapshot").$type<PricedSnapshot>().notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("proposal_acceptances_proposal_idx").on(t.proposalId, t.acceptedAt)],
);

/**
 * The page where a proposal's client chooses between budget tiers, opened by
 * its token without an account. `offer` is what they choose from, copied when
 * it's sent so its prices hold; sending new prices replaces it and moves
 * `revision` on. Withdrawing the link keeps the answers.
 */
export const choiceLinks = pgTable(
  "choice_links",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    offer: jsonb("offer").$type<ChoiceOffer>().notNull(),
    revision: integer("revision").notNull().default(1),
    /** When the prices on it were last sent. */
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull().default(""),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("choice_links_token_idx").on(t.token), index("choice_links_proposal_idx").on(t.proposalId)],
);

/** Where a client's choice stands: waiting for the team, replaced by a newer one, or answered. */
export type ChoiceState = "pending" | "replaced" | "approved" | "sent_back";

/** A choice a client sent, kept whatever happens to it. */
export const choiceAnswers = pgTable(
  "choice_answers",
  {
    id: text("id").primaryKey(),
    linkId: text("link_id")
      .notNull()
      .references(() => choiceLinks.id, { onDelete: "cascade" }),
    /** The link's revision they chose from. */
    revision: integer("revision").notNull(),
    picks: jsonb("picks").$type<ChoicePicks>().notNull(),
    /** What it changes from the drawing, and the totals they saw. */
    changes: jsonb("changes").$type<ChoiceChange[]>().notNull(),
    total: jsonb("total").$type<Money>().notNull(),
    name: text("name").notNull(),
    email: text("email").notNull().default(""),
    note: text("note").notNull().default(""),
    ip: text("ip").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    state: text("state").$type<ChoiceState>().notNull().default("pending"),
    /** The team's note when they sent it back. */
    reply: text("reply").notNull().default(""),
    answeredByName: text("answered_by_name").notNull().default(""),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("choice_answers_link_idx").on(t.linkId, t.createdAt)],
);

// ------------------------------------------------------------- BOM sheets

/**
 * Independent bills of materials: project-level sheets typed, pasted or
 * looked up like a spreadsheet (core BomSheetDoc). A flowmap's own BOM is
 * not stored here: it's counted from the map. `sourceOptionId` is the
 * flowmap a sheet was unlinked from, so it can be linked back; null for one
 * made from scratch (or when that flowmap is gone).
 */
export const bomSheets = pgTable(
  "bom_sheets",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    doc: jsonb("doc").$type<BomSheetDoc>().notNull(),
    sourceOptionId: text("source_option_id").references(() => roomOptions.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("bom_sheets_project_idx").on(t.projectId)],
);

// ------------------------------------------------------------- audit log

/**
 * Who did what, and when, in a team: projects and files made, shared,
 * approved, deleted and exported, and changes to the team itself. Rows are
 * only ever added. The actor's name and email, and the target's name, are
 * copied in, so the log still reads right after a rename or a removal.
 */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** Null for something the server did by itself, or once the account is deleted. */
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull().default(""),
    actorEmail: text("actor_email").notNull().default(""),
    /** e.g. "project.created", "flowmap.approved", "team.member_removed". */
    action: text("action").notNull(),
    /** What it was done to: "project" | "sketch" | "flowmap" | "member" | "invite" | "team". */
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull().default(""),
    targetName: text("target_name").notNull().default(""),
    /** The project it happened in, when there is one (not a foreign key: the log outlives the project). */
    projectId: text("project_id"),
    projectName: text("project_name").notNull().default(""),
    /** Anything else worth showing: emails shared with, roles, formats, from and to. */
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_events_team_idx").on(t.teamId, t.createdAt)],
);

// ------------------------------------------------------ API keys, webhooks

/**
 * A team's key for the read-only public API (/v1). Only a hash of the key is
 * kept; the key itself is shown once, when an owner or admin makes it.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The start of the key ("rigg_k1a2b3"), to tell keys apart in the list. */
    prefix: text("prefix").notNull(),
    /** sha256 of the whole key, hex. */
    hash: text("hash").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull().default(""),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("api_keys_hash_idx").on(t.hash), index("api_keys_team_idx").on(t.teamId)],
);

/** Where a team wants events POSTed, signed with the endpoint's secret. */
export const webhooks = pgTable(
  "webhooks",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    description: text("description").notNull().default(""),
    /** Event names it gets, e.g. ["flowmap.approved"]; ["*"] = all. */
    events: jsonb("events").$type<string[]>().notNull(),
    /** "whsec_…": the HMAC key the receiver checks signatures with. */
    secret: text("secret").notNull(),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("webhooks_team_idx").on(t.teamId)],
);

export type WebhookDeliveryState = "pending" | "succeeded" | "failed";

/**
 * One event on its way to one endpoint. Failed sends are retried with
 * backoff until they succeed or run out of attempts. A "changed" event waits
 * a little before it goes, so a burst of saves sends one event.
 */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    webhookId: text("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    /** What it is about ("flowmap:opt_…"), to fold repeated "changed" events into one. */
    subject: text("subject").notNull().default(""),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    state: text("state").$type<WebhookDeliveryState>().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastStatus: integer("last_status"),
    lastError: text("last_error").notNull().default(""),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("webhook_deliveries_due_idx").on(t.state, t.nextAttemptAt),
    index("webhook_deliveries_hook_idx").on(t.webhookId, t.createdAt),
  ],
);

/**
 * Fonts a team uploaded (Settings > Fonts), e.g. their brand typeface for
 * proposals. Someone must confirm the team holds a licence for each one; who
 * and when is kept with the file.
 */
export const teamFonts = pgTable(
  "team_fonts",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** The family name people pick it by, e.g. "Söhne". */
    family: text("family").notNull(),
    /** 100–900. */
    weight: integer("weight").notNull().default(400),
    style: text("style").$type<"normal" | "italic">().notNull().default("normal"),
    /** In the media store: fonts/<teamId>/<id>.<ext>. */
    fileKey: text("file_key").notNull(),
    format: text("format").$type<"woff2" | "woff" | "ttf" | "otf">().notNull(),
    fileName: text("file_name").notNull().default(""),
    /** Free text: where the licence came from (foundry, order number). */
    licenceNote: text("licence_note").notNull().default(""),
    licenceConfirmedBy: text("licence_confirmed_by").references(() => users.id, { onDelete: "set null" }),
    licenceConfirmedAt: timestamp("licence_confirmed_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [index("team_fonts_team_idx").on(t.teamId)],
);

/**
 * Things that happened for one person: comments on files they can open,
 * @mentions and replies. The web app polls these to show desktop
 * notifications; emails go out when they are made. Prefs decide which exist.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Why they got it: a @mention, a reply in their thread, or any comment on a file they can open. */
    reason: text("reason").$type<NotificationReason>().notNull(),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull().default(""),
    projectId: text("project_id"),
    /** The flowmap commented on, or the drawing package. */
    optionId: text("option_id"),
    packageId: text("package_id"),
    commentId: text("comment_id"),
    /** What to show: e.g. "Lobby flowmap", and the comment's first words. */
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    readAt: timestamp("read_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

/**
 * Phones that get push notifications: one row per Rigg Survey install that
 * allowed them, with the native token Apple (APNs) or Google (FCM) gave it.
 * A token moves to whoever signs in on that phone last. It belongs to the
 * session that registered it, so signing out (or a revoked or expired
 * session) stops the pushes.
 */
export const pushDevices = pgTable(
  "push_devices",
  {
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    /** "ios" tokens go to APNs, "android" ones to FCM. */
    platform: text("platform").$type<"ios" | "android">().notNull(),
    /** Debug builds on iOS get sandbox APNs tokens. */
    sandbox: boolean("sandbox").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("push_devices_user_idx").on(t.userId)],
);

// --------------------------------------------------------------- invoices

/**
 * How an accepted proposal is billed: the stages (deposit, progress, final…)
 * its accepted total is split into. One per proposal; made when the team
 * first sets up billing.
 */
export const billingSchedules = pgTable("billing_schedules", {
  proposalId: text("proposal_id")
    .primaryKey()
    .references(() => proposals.id, { onDelete: "cascade" }),
  schedule: jsonb("schedule").$type<BillingSchedule>().notNull(),
  ...timestamps,
});

/** What an invoice bills: a stage of an accepted proposal, an accepted change order, or anything (manual). */
export type InvoiceKind = import("@signal/core").InvoiceKindId;

/**
 * An invoice. Amounts are frozen when it's raised (minor units, in
 * `currency`). It gets its number, and its client link works, when sent;
 * after that it's locked and can only be voided. Part-paid, paid and overdue
 * follow from its payments and due date (core invoiceStatus).
 */
export const invoices = pgTable(
  "invoices",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    proposalId: text("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
    /** The acceptance (or change order re-acceptance) it bills; no foreign key so it outlives a deleted record. */
    acceptanceId: text("acceptance_id"),
    /** The billing stage it bills (schedule stage id), for stage invoices. */
    stageId: text("stage_id"),
    kind: text("kind").$type<InvoiceKind>().notNull().default("manual"),
    state: text("state").$type<InvoiceState>().notNull().default("draft"),
    number: text("number"),
    issueDate: text("issue_date"),
    dueDate: text("due_date"),
    terms: text("terms").notNull().default("net30"),
    currency: text("currency").notNull(),
    lines: jsonb("lines").$type<InvoiceLine[]>().notNull().default([]),
    taxes: jsonb("taxes").$type<{ name: string; percent: number; amount?: number }[]>().notNull().default([]),
    subtotal: bigint("subtotal", { mode: "number" }).notNull().default(0),
    total: bigint("total", { mode: "number" }).notNull().default(0),
    billTo: jsonb("bill_to").$type<BillTo>().notNull(),
    /** Printed under "For", e.g. "Proposal Frankfurt HQ · Deposit (50%)". */
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** The client link's secret; set when sent. */
    token: text("token"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    /** Last export to QuickBooks or Xero (file), so it isn't brought in twice. */
    exportedAt: timestamp("exported_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("invoices_team_idx").on(t.teamId),
    index("invoices_project_idx").on(t.projectId),
    index("invoices_proposal_idx").on(t.proposalId),
    uniqueIndex("invoices_team_number_idx").on(t.teamId, t.number),
    uniqueIndex("invoices_token_idx").on(t.token),
  ],
);

/** A payment the team recorded against an invoice by hand (Rigg takes no payments). */
export const invoicePayments = pgTable(
  "invoice_payments",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    amount: bigint("amount", { mode: "number" }).notNull(),
    date: text("date").notNull(),
    method: text("method").$type<PaymentMethod>().notNull().default("bank"),
    reference: text("reference").notNull().default(""),
    note: text("note").notNull().default(""),
    recordedBy: text("recorded_by").references(() => users.id, { onDelete: "set null" }),
    recordedByName: text("recorded_by_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invoice_payments_invoice_idx").on(t.invoiceId)],
);

// ------------------------------------------------- accounting connections

/** Accounting systems a team can push invoices to. */
export type AccountingProvider = "quickbooks" | "xero";

/** Per-provider choices: which account, item and tax codes invoices are coded to. */
export interface AccountingSettings {
  /** Push each invoice when it's sent, and payments/voids as they happen (default true). */
  autoPush?: boolean;
  /** Xero: income account code for invoice lines (e.g. "200"). */
  accountCode?: string;
  /** Xero: tax type on lines when the invoice has tax (e.g. "OUTPUT2"); QuickBooks: tax code id. */
  taxCode?: string;
  /** Xero: tax type on lines without tax (e.g. "NONE"); QuickBooks: tax code id for untaxed lines. */
  noTaxCode?: string;
  /** Xero: bank account code payments are paid into. QuickBooks: deposit account id (default Undeposited Funds). */
  paymentAccount?: string;
  /** QuickBooks: product/service item id invoice lines use. */
  itemId?: string;
}

/**
 * A team's link to QuickBooks Online or Xero (OAuth 2). Tokens are stored
 * encrypted (AES-256-GCM, ACCOUNTING_TOKEN_KEY); one connection per team and
 * provider, to one company (QuickBooks realm / Xero tenant).
 */
export const accountingConnections = pgTable(
  "accounting_connections",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    provider: text("provider").$type<AccountingProvider>().notNull(),
    /** QuickBooks realmId / Xero tenantId. */
    tenantId: text("tenant_id").notNull(),
    tenantName: text("tenant_name").notNull().default(""),
    /** Company facts read at connect: country, home currency, multi-currency on. */
    meta: jsonb("meta").$type<{ country?: string; homeCurrency?: string; multiCurrency?: boolean; sandbox?: boolean }>().notNull().default({}),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token").notNull(),
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }).notNull(),
    settings: jsonb("settings").$type<AccountingSettings>().notNull().default({}),
    /** Set when the link stops working (refresh refused); cleared on reconnect. */
    brokenAt: timestamp("broken_at", { withTimezone: true }),
    connectedBy: text("connected_by").references(() => users.id, { onDelete: "set null" }),
    connectedByName: text("connected_by_name").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("accounting_connections_team_provider_idx").on(t.teamId, t.provider)],
);

/** Where an invoice landed in an accounting system, and how the last push went. */
export const accountingSyncs = pgTable(
  "accounting_syncs",
  {
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    provider: text("provider").$type<AccountingProvider>().notNull(),
    /** The connection's company when it was pushed (a reconnect to another company starts over). */
    tenantId: text("tenant_id").notNull(),
    remoteId: text("remote_id"),
    remoteNumber: text("remote_number"),
    /** The accounting system's total, to flag tax worked out differently. */
    remoteTotal: bigint("remote_total", { mode: "number" }),
    /** Rigg payment id -> remote payment id. */
    payments: jsonb("payments").$type<Record<string, string>>().notNull().default({}),
    voided: boolean("voided").notNull().default(false),
    state: text("state").$type<"synced" | "failed">().notNull(),
    error: text("error"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.invoiceId, t.provider] })],
);

// -------------------------------------------- Sign in with Rigg (AI agents)

/**
 * An app that asked to use "Sign in with Rigg" (ChatGPT, Claude, an agent on
 * someone's computer). Apps register themselves (RFC 7591) and hold no secret;
 * where they may send people back to is limited in apps/api/src/oauth.ts.
 */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  /** What the app calls itself. Not proof of who it is: the redirect address is. */
  name: text("name").notNull().default(""),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  /** The address it registered at (https://api.rigg.design), named as the issuer in every answer to it. */
  issuer: text("issuer").notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One person letting one app read one team's work as them. Deleted when they disconnect it. */
export const oauthGrants = pgTable(
  "oauth_grants",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    /** The app's name as shown when it was allowed. */
    appName: text("app_name").notNull(),
    scope: text("scope").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    /** PKCE S256 challenge the code must be exchanged against. */
    codeChallenge: text("code_challenge").notNull(),
    /** When the app exchanged its code. Null: allowed, but the app never finished connecting. */
    connectedAt: timestamp("connected_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("oauth_grants_user_idx").on(t.userId), index("oauth_grants_client_idx").on(t.clientId)],
);

/** Codes and tokens of a grant; only hashes are kept. */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    /** sha256 of the token, hex. */
    hash: text("hash").primaryKey(),
    grantId: text("grant_id")
      .notNull()
      .references(() => oauthGrants.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"code" | "access" | "refresh">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** When a code or refresh token was exchanged: each works once. */
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("oauth_tokens_grant_idx").on(t.grantId)],
);
