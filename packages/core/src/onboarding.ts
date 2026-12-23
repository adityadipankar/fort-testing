import { z } from "zod";

/**
 * Questions asked once, right after sign-up in RiggStudio. The values are
 * stored; the labels are what people see. Change a label freely, but keep a
 * value once it is in use, since saved answers refer to it.
 */
export const TEAM_SIZES = [
  { value: "1-2", label: "1–2" },
  { value: "3-5", label: "3–5" },
  { value: "5+", label: "5+" },
] as const;

export const ORGANIZATION_TYPES = [
  { value: "commercial_integrator", label: "Commercial integrator" },
  { value: "residential_integrator", label: "Residential integrator" },
  { value: "higher_ed", label: "Higher ed" },
  { value: "consultant", label: "Consultant" },
  { value: "distributor", label: "Distributor" },
  { value: "manufacturer", label: "Manufacturer" },
  { value: "end_user", label: "End user" },
  { value: "other", label: "Others" },
] as const;

export const EXPLORE_FIRST = [
  { value: "sketch", label: "Sketch", hint: "Draw the room and mark what goes on the floor, walls and ceiling." },
  { value: "flowmap", label: "Flowmap", hint: "Connect devices port to port and back to the rack." },
  { value: "bom", label: "BOM", hint: "See the bill of materials a flowmap adds up to." },
] as const;

/** "Let's create your first design": the kind of room it is for. */
export const FIRST_DESIGN_ROOMS = [
  { value: "meeting_room", label: "Meeting room", roomName: "Meeting room", template: "starter:meeting-room" },
  { value: "auditorium", label: "Auditorium", roomName: "Auditorium", template: "starter:auditorium" },
  { value: "classroom", label: "Classroom", roomName: "Classroom", template: "starter:classroom" },
  { value: "residential_room", label: "Residential room", roomName: "Residential room", template: "starter:residential" },
] as const;

const values = <T extends readonly { value: string }[]>(xs: T) => xs.map((x) => x.value) as [T[number]["value"], ...T[number]["value"][]];

export const OnboardingAnswers = z.object({
  teamSize: z.enum(values(TEAM_SIZES)).optional(),
  organization: z.enum(values(ORGANIZATION_TYPES)).optional(),
  explore: z.enum(values(EXPLORE_FIRST)).optional(),
  roomType: z.enum(values(FIRST_DESIGN_ROOMS)).optional(),
});
export type OnboardingAnswers = z.infer<typeof OnboardingAnswers>;
export type TeamSize = (typeof TEAM_SIZES)[number]["value"];
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number]["value"];
export type ExploreFirst = (typeof EXPLORE_FIRST)[number]["value"];
export type FirstDesignRoom = (typeof FIRST_DESIGN_ROOMS)[number]["value"];
