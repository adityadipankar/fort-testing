import { RoomDesign } from "./model";

/** What a room template holds: the room's sketch and its flowmaps (each flowmap's BOM comes from its design). */
export interface RoomTemplateContent {
  /** The room's description, kept so a new room starts with the same brief. */
  description: string;
  sketch: RoomDesign;
  flowmaps: { name: string; design: RoomDesign }[];
}

/**
 * A design made ready for reuse in another room: what belongs to the site it
 * came from (photos and recordings, the imported floor plan, comments) is
 * left out; the drawing, areas, objects, racks, cables, layout and products stay.
 */
export function templateDesign(design: RoomDesign): RoomDesign {
  const { background: _plan, ...sketch } = design.sketch;
  return RoomDesign.parse({
    ...design,
    sketch,
    comments: [],
    objects: design.objects.map((o) => ({ ...o, media: [] })),
  });
}
