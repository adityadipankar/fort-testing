import { cadSvg, readCad, type CadSvg } from "./cadSvg";

/** A large drawing takes seconds to read, so that runs beside the page (planFile.ts openCad). */
export type CadAnswer = { drawing: CadSvg } | { error: string };

const ctx = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
if (ctx) ctx.font = "100px Arial, sans-serif";

self.onmessage = (e: MessageEvent<{ file: ArrayBuffer; name: string }>) => {
  let answer: CadAnswer;
  try {
    answer = { drawing: cadSvg(readCad(new Uint8Array(e.data.file), e.data.name), ctx ? (t) => ctx.measureText(t).width / 100 : undefined) };
  } catch (err) {
    answer = { error: err instanceof Error ? err.message : "That drawing couldn't be read." };
  }
  self.postMessage(answer);
};
