import { outlineRoom, type PlanPicture, type Point } from "@signal/core";

/** Finding the walls takes a second or two, so it runs beside the page (planFile.ts findRoom). */
self.onmessage = (e: MessageEvent<{ picture: PlanPicture; mmPerPx: number; at: Point }>) => {
  const { picture, mmPerPx, at } = e.data;
  self.postMessage(outlineRoom(picture, mmPerPx, at));
};
