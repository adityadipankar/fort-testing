import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tokensCss } from "../src";
import { filesIn, lintColours, lintCss, lintPrintCss, lintRnStyles, rel, ROOT } from "./lint";

/**
 * Every surface (web app, marketing site, mobile app, PDF report) takes its
 * colours, type, spacing, radii, sizes, shadows, motion, opacity and layers
 * from @signal/tokens. See packages/tokens/README.md for the ramps.
 *
 * Files listed in pending.json still have off-ramp values from before this
 * guard; they may not gain any (the count can only go down). Remove a file
 * from the list once it is clean.
 */
const pending: Record<string, number> = JSON.parse(readFileSync(join(__dirname, "pending.json"), "utf8"));
const read = (f: string) => readFileSync(f, "utf8");

function expectClean(problems: string[]) {
  const byFile = new Map<string, string[]>();
  for (const p of problems) {
    const f = p.split(":")[0]!;
    byFile.set(f, [...(byFile.get(f) ?? []), p]);
  }
  const bad = [...byFile].flatMap(([f, list]) => (list.length > (pending[f] ?? 0) ? list : []));
  expect(bad).toEqual([]);
}

const tokenVars = new Set([...tokensCss().matchAll(/--([\w-]+):/g)].map((m) => m[1]));
/** Layout variables a stylesheet derives from tokens itself (e.g. the site's wrap width) count as known; lintCss checks their values. */
const localVars = (f: string) => new Set([...read(f).matchAll(/(?:^|[;{\s])--([\w-]+)\s*:/g)].map((m) => m[1]!));
const unknownVars = (f: string) => {
  const local = localVars(f);
  return [...read(f).matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]!).filter((v) => !tokenVars.has(v) && !local.has(v)).map((v) => `${rel(f)} --${v} is not a token`);
};

describe.each([
  ["web app", "apps/web/src/styles.css"],
  ["marketing site", "apps/site/src/site.css"],
  ["Mac app offline page", "apps/desktop/src/offline.css"],
  ["Mac app loading screen", "apps/desktop/src/splash.css"],
  ["Mac app tab strip", "apps/desktop/src/strip.css"],
])("%s stylesheet", (_, path) => {
  const file = join(ROOT, path);
  it("stays on the ramps", () => expectClean(lintCss(file, read(file))));
  it("only uses custom properties that the tokens define", () => expect(unknownVars(file)).toEqual([]));
});

describe("components", () => {
  // Manufacturers' own logo colours are the one exception.
  const brandLogos = new Set(["apps/web/src/ui/Logo.tsx"]);
  it("have no raw colours (web, site, mobile)", () => {
    const tsx = [
      ...filesIn("apps/web/src", (f) => /\.tsx?$/.test(f)),
      ...filesIn("apps/site", (f) => /\.tsx?$/.test(f) && !f.includes("/test/")),
      ...filesIn("apps/mobile/src", (f) => /\.tsx?$/.test(f)),
    ].filter((f) => !brandLogos.has(rel(f)));
    expectClean(tsx.flatMap((f) => lintColours(f, read(f))));
  });

  it("mobile styles stay on the ramps", () => {
    const files = filesIn("apps/mobile/src", (f) => f.endsWith(".tsx"));
    expectClean(files.flatMap((f) => lintRnStyles(f, read(f))));
  });
});

describe("PDF report", () => {
  const files = filesIn("packages/report/src", (f) => f.endsWith(".ts"));
  it("takes its colours from the tokens", () => expectClean(files.flatMap((f) => lintColours(f, read(f)))));
  it("takes type, line height, tracking, weight and spacing from the print ramp", () =>
    expectClean(files.flatMap((f) => lintPrintCss(f, read(f)))));
});

describe("pending list", () => {
  it("only names files that still exist", () => {
    for (const f of Object.keys(pending)) expect(() => read(join(ROOT, f)), f).not.toThrow();
  });
});

/** The app shows its own dialogs (apps/web/src/ui/Dialog.tsx), never the browser's alert, confirm or prompt. */
describe("no browser dialogs", () => {
  it.each(["apps/web/src", "apps/site/src"])("%s", (dir) => {
    const hits = filesIn(dir, (f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .flatMap((f) =>
        read(f)
          .split("\n")
          .map((line, i) => ({ line, i }))
          .filter(({ line }) => !/^\s*(\*|\/\/)/.test(line) && /(^|[^.\w])(window\.)?(alert|confirm|prompt)\(/.test(line))
          .map(({ i }) => `${rel(f)}:${i + 1}`),
      );
    expect(hits).toEqual([]);
  });
});
