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
  | { kind: "flow"; optionId: string; version: number; roomName: string; roomCode: string; optionName: string; sheet: string }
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

export interface RoomMeta {
  id: string;
  projectId: string;
  name: string;
  code: string;
  description: string;
  surveyVersion: number;
  surveyStatus: SurveyStatus;
  surveyedBy: string;
  assignedTo: string;
  surveySubmittedAt: string | null;
  createdAt: string;
  updatedAt: string;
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
