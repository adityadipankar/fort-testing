import { outlineRoom, outlineRooms, type PlanPicture, type Point } from "@signal/core";

/** Finding the walls takes a second or two, so it runs beside the page (planFile.ts findRoom, findAllRooms). Without `at`, every room on the picture. */
self.onmessage = (e: MessageEvent<{ picture: PlanPicture; mmPerPx: number; at?: Point }>) => {
  const { picture, mmPerPx, at } = e.data;
  self.postMessage(at ? outlineRoom(picture, mmPerPx, at) : outlineRooms(picture, mmPerPx));
};
