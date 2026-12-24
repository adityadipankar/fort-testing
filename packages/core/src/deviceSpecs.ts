import { z } from "zod";

/**
 * What a device type's specs are made of, and what a team may change about
 * them. The types themselves, and how a product is read, are in deviceTypes.ts.
 */

/** Where a spec is decided: by the room, on the flowmap, or by the product each tier picks. */
export const SpecPlace = z.enum(["flowmap", "tier"]);
export type SpecPlace = z.infer<typeof SpecPlace>;

/** A spec's value on a product: a number, or one of its choices, or free text. */
export const SpecValue = z.union([z.number().finite(), z.string().max(120)]);
export type SpecValue = z.infer<typeof SpecValue>;

export const DeviceSpec = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["number", "choice", "text"]),
  /** Printed after a number: `"`, "lm". */
  unit: z.string().trim().max(12).optional(),
  /** What a choice can be. */
  options: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  on: SpecPlace,
});
export type DeviceSpec = z.infer<typeof DeviceSpec>;

/** How many specs of its own a team can add to one type. */
export const MAX_ADDED_SPECS = 20;

/** A team's changes to one device type. Anything left out is as Rigg ships it. */
export const DeviceTypeSettings = z.object({
  /** Built-in specs switched the other way, or hidden, by spec id. */
  specs: z.record(z.string().max(40), z.object({ on: SpecPlace.optional(), hidden: z.boolean().optional() })).optional(),
  /** The team's own specs. */
  added: z
    .array(DeviceSpec)
    .max(MAX_ADDED_SPECS)
    .refine((s) => new Set(s.map((x) => x.id)).size === s.length, "Each spec can be listed once.")
    .optional(),
  /** The usual height of its center above the floor on a wall, where it differs from Rigg's (roomPlaces.ts). */
  heightMm: z.number().positive().max(50_000).optional(),
});
export type DeviceTypeSettings = z.infer<typeof DeviceTypeSettings>;

/** A team's changes, by device type id. */
export const TeamDeviceTypes = z.record(z.string().max(64), DeviceTypeSettings).refine((r) => Object.keys(r).length <= 400, "Too many device types.");
export type TeamDeviceTypes = z.infer<typeof TeamDeviceTypes>;
