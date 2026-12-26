import { acrossOpenings, closedAreas, pictureAreas, withoutHatching, type PlanArea, type PlanLine, type PlanPicture, type Point } from "@signal/core";

/** The closed areas of a drawing take up to a few seconds to work out, so that runs beside the page (planFile.ts closedAreasOf). */
export type AreasAsked = { lines: PlanLine[]; mmPerUnit: number; slack: number } | { picture: PlanPicture; rooms: Point[][] };
self.onmessage = (e: MessageEvent<AreasAsked>) => {
  const ask = e.data;
  let areas: PlanArea[];
  if ("picture" in ask) areas = pictureAreas(ask.picture, ask.rooms);
  else {
    const lines = withoutHatching(ask.lines);
    areas = closedAreas([...lines, ...acrossOpenings(lines, ask.mmPerUnit, ask.slack)], ask.slack);
  }
  self.postMessage(areas);
};
