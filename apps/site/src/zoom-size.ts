/** The widest a picture is in the app. Files saved at twice their size say so in their width, so they are brought back to it. */
export const APP_W = 1440;
/** Narrower pictures than this are read well enough where they are. */
export const WIDE = 500;
/** Text in the app is 12 to 14 pixels; below this share of it, it can't be read. */
const LEAST = 0.8;

export const isWide = (w: number, h: number) => w >= WIDE && w > h;

/** How large to show a picture `w` by `h` where there is `room` pixels of height: as tall as fits, never larger than in the app, never too small to read. */
export function zoomSize(w: number, h: number, room: number) {
  const app = Math.min(w, APP_W);
  const tall = (app * h) / w;
  const scale = Math.min(1, Math.max(LEAST, room / tall));
  return { w: Math.round(app * scale), h: Math.round(tall * scale) };
}
