import { RoomDesign } from "./model";
import type { RoomType } from "./roomTypes";

/** What a room template holds: the room's sketch and its flowmaps (each flowmap's BOM comes from its design). */
export interface RoomTemplateContent {
  /** The room's description, kept so a new room starts with the same brief. */
  description: string;
  /** The room's type; older templates have none and make a plain room. */
  type?: RoomType;
  sketch: RoomDesign;
  flowmaps: { name: string; design: RoomDesign }[];
}

/**
 * A design made ready for reuse in another room: what belongs to the site it
 * came from (photos and recordings, the imported floor plan, comments, who
 * else supplies or installs things) is left out; the drawing, areas, objects, racks, cables, layout and products stay.
 */
export function templateDesign(design: RoomDesign): RoomDesign {
  const { background: _plan, ...sketch } = design.sketch;
  return RoomDesign.parse({
    ...design,
    sketch,
    comments: [],
    objects: design.objects.map(({ suppliedBy: _s, installedBy: _i, ...o }) => ({ ...o, media: [] })),
    racks: design.racks.map(({ suppliedBy: _s, installedBy: _i, ...r }) => r),
  });
}
