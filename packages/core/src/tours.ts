import { z } from "zod";

/**
 * The first-time guided tours in RiggStudio, one per screen people work in.
 * The ids are stored with each account once its tour has been shown, so keep
 * an id once it is in use.
 */
export const TOUR_IDS = ["dashboard", "project", "sketch", "flowmap", "bom", "proposal", "invoice"] as const;
export const TourId = z.enum(TOUR_IDS);
export type TourId = z.infer<typeof TourId>;

/** Tips over a single tool. The first time they wait for "Got it", and later they show for a moment. Remembered beside the tours, so keep these ids too. */
export const TIP_IDS = ["trace_mark", "trace_found", "trace_done", "trace_auto"] as const;
export type TipId = (typeof TIP_IDS)[number];

export const SeenId = z.enum([...TOUR_IDS, ...TIP_IDS]);
export type SeenId = z.infer<typeof SeenId>;
