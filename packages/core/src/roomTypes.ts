import { z } from "zod";

/**
 * What kind of place a room is. Rigg calls every surveyed place a "room"
 * (decided 2026-12-21); the type lets a stage, a venue or an outdoor site
 * read as what it is without renaming rooms everywhere.
 */
export const ROOM_TYPES = [
  { id: "room", label: "Room" },
  { id: "meeting", label: "Meeting room" },
  { id: "classroom", label: "Classroom" },
  { id: "auditorium", label: "Auditorium" },
  { id: "venue", label: "Venue or hall" },
  { id: "stage", label: "Stage" },
  { id: "studio", label: "Studio" },
  { id: "outdoor", label: "Outdoor site" },
  { id: "equipment", label: "Equipment room" },
  { id: "other", label: "Other" },
] as const;

export type RoomType = (typeof ROOM_TYPES)[number]["id"];

export const RoomType = z.enum(ROOM_TYPES.map((t) => t.id) as [RoomType, ...RoomType[]]);

export const DEFAULT_ROOM_TYPE: RoomType = "room";

/** The label for a room type; an unknown or missing one reads as a plain room. */
export function roomTypeLabel(type: string | null | undefined): string {
  return ROOM_TYPES.find((t) => t.id === type)?.label ?? "Room";
}

/** A room type read from storage or a request, falling back to a plain room. */
export function toRoomType(type: unknown): RoomType {
  return RoomType.safeParse(type).success ? (type as RoomType) : DEFAULT_ROOM_TYPE;
}
