import { z } from "zod";

/**
 * The first-time guided tours in RiggStudio, one per screen people work in.
 * The ids are stored with each account once its tour has been shown, so keep
 * an id once it is in use.
 */
export const TOUR_IDS = ["dashboard", "project", "sketch", "flowmap", "bom", "proposal", "invoice"] as const;
export const TourId = z.enum(TOUR_IDS);
export type TourId = z.infer<typeof TourId>;
