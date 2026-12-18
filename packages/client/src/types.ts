import type { Money, OptionStatus, Product, RoomDesign, SurveyStatus } from "@signal/core";

/** Shapes of the API's JSON responses (dates arrive as ISO strings). */

export interface Project {
  id: string;
  name: string;
  client: string;
  site: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

/** The picture on a project card: its latest flowmap, else its latest survey. */
export type ProjectCover =
  | { kind: "flow"; optionId: string; version: number; roomName: string; roomCode: string; optionName: string }
  | { kind: "survey"; roomId: string; stamp: string; roomName: string; roomCode: string };

/** A project as listed: with counts, its last edit and its cover. */
export interface ProjectSummary extends Project {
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
  /** The sketch as it is now, for a flowmap from a sketch that was never submitted. */
  draft: RoomDesign | null;
}

export interface Room extends RoomMeta {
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
  updatedAt: string;
  /** The sketch version it was based on (null: started from a sketch never submitted). */
  basedOnRev: number | null;
}

export interface Option extends Omit<OptionSummary, "objectCount" | "connectionCount" | "grandTotal"> {
  design: RoomDesign;
}

export interface RoomSummary extends RoomMeta {
  areaCount: number;
  objectCount: number;
  options: OptionSummary[];
}

export interface ProjectTree extends Project {
  rooms: RoomSummary[];
}

export type TeamRole = "owner" | "admin" | "member";

export interface Session {
  user: { id: string; email: string; name: string; /** False until they open the link in the sign-up email (or sign in with Google). */ emailVerified?: boolean };
  team: { id: string; name: string };
  role: TeamRole;
  teams: { id: string; name: string; role: TeamRole }[];
  expiresAt: string;
}

export interface Invite {
  id: string;
  teamId: string;
  role: TeamRole;
  email: string;
  expiresAt: string;
  createdAt: string;
}

export interface TeamInfo {
  team: { id: string; name: string };
  role: TeamRole;
  members: { id: string; email: string; name: string; role: TeamRole; joinedAt: string }[];
  invites: Invite[];
}

export type { Product };
