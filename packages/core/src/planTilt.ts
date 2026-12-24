import type { PlanPicture } from "./planOutline";

/** Darker than this is drawn. */
const DARK = 200;
/** A scan put down by hand is off by a few degrees. More than this is how the building stands. */
const MOST = 15;
const [COARSE, FINE] = [0.5, 0.1];
/** Less than this doesn't show, and is less than can be told for certain. */
const LEAST = 0.4;
/** How much better the walls have to line up before it is worth saying. */
const BETTER = 1.25;
const MOST_DOTS = 60_000;

/**
 * How many degrees clockwise a drawing has to be turned for its walls to run
 * level and upright, or null when they already do or it can't be told. Seen
 * along its walls, what is drawn falls in few, dark lines; from any other
 * angle it is spread out.
 */
export function tiltOf({ width: w, height: h, light }: PlanPicture): number | null {
  const dots: number[] = [];
  for (let i = 0; i < light.length; i++) if (light[i]! < DARK) dots.push(i);
  if (dots.length < 100) return null;
  const every = Math.max(1, dots.length / MOST_DOTS);
  const [xs, ys] = [new Float32Array(Math.floor(dots.length / every)), new Float32Array(Math.floor(dots.length / every))];
  for (let k = 0; k < xs.length; k++) {
    const i = dots[Math.floor(k * every)]!;
    [xs[k], ys[k]] = [(i % w) - w / 2, Math.floor(i / w) - h / 2];
  }
  const half = Math.ceil(Math.hypot(w, h) / 2) + 1;
  const score = (deg: number) => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const [across, down] = [new Float32Array(2 * half + 1), new Float32Array(2 * half + 1)];
    for (let k = 0; k < xs.length; k++) {
      // Shared between the two lines it falls on, or drawings that are straight to the pixel would always win.
      const [x, y] = [xs[k]! * c - ys[k]! * s + half, xs[k]! * s + ys[k]! * c + half];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      across[i]! += 1 - (x - i);
      across[i + 1]! += x - i;
      down[j]! += 1 - (y - j);
      down[j + 1]! += y - j;
    }
    let sum = 0;
    for (let i = 0; i < across.length; i++) sum += across[i]! ** 2 + down[i]! ** 2;
    return sum;
  };
  const best = (from: number, to: number, step: number) => {
    let [at, most] = [0, -1];
    for (let n = 0; n <= Math.round((to - from) / step); n++) {
      const deg = from + n * step;
      const now = score(deg);
      if (now > most) [at, most] = [deg, now];
    }
    return at;
  };
  const near = best(-MOST, MOST, COARSE);
  const deg = +best(near - COARSE, near + COARSE, FINE).toFixed(1);
  return Math.abs(deg) >= LEAST && Math.abs(deg) < MOST && score(deg) > BETTER * score(0) ? deg : null;
}
