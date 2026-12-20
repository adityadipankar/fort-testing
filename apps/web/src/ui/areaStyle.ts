import { space } from "@signal/tokens";

/** The dash and gap of an area's outline in screen px, shared by the flowmap and the sketch so areas look alike in both. */
export const AREA_DASH = [space[2], space[1] * 1.25] as const;
