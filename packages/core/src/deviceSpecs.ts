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

/**
 * What the building has to have ready where a device goes. Anything left out
 * is what is usual for its type (siteWork.ts); 0, "" and false say it needs none.
 */
export const SiteNeeds = z.object({
  /** Power outlets. */
  outlets: z.number().int().min(0).max(99).optional(),
  /** Data points on the building's network. */
  data: z.number().int().min(0).max(99).optional(),
  /** The box or plate in the wall, e.g. "1-gang box". */
  plate: z.string().trim().max(40).optional(),
  /** Backing in the wall to fix it to. */
  backing: z.boolean().optional(),
});
export type SiteNeeds = z.infer<typeof SiteNeeds>;

/** How many specs of its own a team can add to one type. */
export const MAX_ADDED_SPECS = 20;

const TypeLength = z.number().positive().max(100_000).optional();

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
  /** Its usual size, where that differs from Rigg's (sizes.ts). */
  size: z.object({ widthMm: TypeLength, depthMm: TypeLength, heightMm: TypeLength }).optional(),
  /** What it usually needs on site, where that differs from Rigg's (siteWork.ts). */
  needs: SiteNeeds.optional(),
  /** The connector its ports usually have, by signal and direction ("usb:in"), where that differs from Rigg's (connectors.ts). */
  connectors: z.record(z.string().max(40), z.string().trim().min(1).max(40)).optional(),
});
export type DeviceTypeSettings = z.infer<typeof DeviceTypeSettings>;

/** A team's changes, by device type id. */
export const TeamDeviceTypes = z.record(z.string().max(64), DeviceTypeSettings).refine((r) => Object.keys(r).length <= 400, "Too many device types.");
export type TeamDeviceTypes = z.infer<typeof TeamDeviceTypes>;
