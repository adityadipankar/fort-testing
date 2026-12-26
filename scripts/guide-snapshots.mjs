/*
 * Takes the pictures in the drawing package's "Learn the tools" guide
 * (Aditya, 2026-12-26): close-ups of the real product with each tool in use,
 * its subject in the middle, in light and dark. Run it again when a tool's
 * look changes.
 *
 *   node scripts/guide-snapshots.mjs <light|dark> <package URL> <signed-in state.json> [folder]
 *
 * The package is a new one in the demo project (Northline AV, Harbor House
 * boardrooms) without floor plans yet, one for each run. `state.json` is a
 * Playwright storage state signed in to the demo team. Needs `playwright`.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const [theme, url, state, folder = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/src/drawings/guide-shots")] = process.argv.slice(2);
if (!["light", "dark"].includes(theme) || !url || !state) {
  console.error("node scripts/guide-snapshots.mjs <light|dark> <package URL> <state.json> [folder]");
  process.exit(1);
}
mkdirSync(folder, { recursive: true });

// ── The drawing: a boardroom and an office, in millimeters ────────────────
const WIDE = 12636; // what the page shows across, with the margins below
const LEFT = 393;
const TOP = 5193;
const UNITS = 2400; // the page's width in the plan's own units
function dxf() {
  const o = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const poly = (layer, points) => {
    o.push("0", "LWPOLYLINE", "8", layer, "90", points.length, "70", 1);
    for (const [x, y] of points) o.push("10", x, "20", y);
  };
  const line = (layer, a, b) => o.push("0", "LINE", "8", layer, "10", a[0], "20", a[1], "11", b[0], "21", b[1]);
  const rect = (layer, x, y, w, h) => poly(layer, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  const text = (x, y, s) => o.push("0", "TEXT", "8", "Text", "10", x, "20", y, "40", 200, "1", s);
  poly("Walls", [[900, 0], [0, 0], [0, 4800], [2800, 4800], [2800, 4950], [-150, 4950], [-150, -150], [900, -150]]);
  poly("Walls", [[4400, 4800], [7200, 4800], [7200, 0], [1800, 0], [1800, -150], [7800, -150], [7800, 0], [7350, 0], [7350, 4800], [8800, 4800], [8800, 4950], [4400, 4950]]);
  poly("Walls", [[10400, 4800], [11850, 4800], [11850, 0], [8700, 0], [8700, -150], [12000, -150], [12000, 4950], [10400, 4950]]);
  for (const [a, b] of [[2800, 4400], [8800, 10400]]) {
    line("Windows", [a, 4800], [b, 4800]);
    line("Windows", [a, 4950], [b, 4950]);
    rect("Windows", a, 4850, b - a, 50);
  }
  for (const x of [900, 7800]) {
    line("Doors", [x, 0], [x, 900]);
    o.push("0", "ARC", "8", "Doors", "10", x, "20", 0, "40", 900, "50", 0, "51", 90);
  }
  rect("Furniture", 2100, 1950, 3600, 1200);
  for (let i = 0; i < 4; i++) {
    rect("Furniture", 2350 + i * 850, 1400, 500, 450);
    rect("Furniture", 2350 + i * 850, 3250, 500, 450);
  }
  rect("Furniture", 9000, 3000, 1600, 800);
  rect("Furniture", 9550, 2350, 500, 500);
  text(3150, 2450, "BOARDROOM");
  text(9250, 1500, "OFFICE");
  o.push("0", "ENDSEC", "0", "EOF");
  return { name: "Level 2.dxf", mimeType: "application/dxf", buffer: Buffer.from(o.join("\n")) };
}

// ── The browser ───────────────────────────────────────────────────────────
/** One picture, in the app's own pixels: as wide as the guide at its narrowest, so what is legible there is legible in the guide. */
const W = 328;
const H = 205;
const DENSITY = 3;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: DENSITY, storageState: state });
await context.addInitScript((t) => localStorage.setItem("riggstudio-theme", t), theme);
const page = await context.newPage();
page.setDefaultTimeout(12000);
const wait = (ms) => page.waitForTimeout(ms);

/** The last saved floor plan, for how it is cropped. */
let plan = null;
page.on("request", (r) => {
  const sent = /PUT|PATCH|POST/.test(r.method()) ? r.postData() : null;
  if (!sent?.includes('"room"')) return;
  const find = (o) => {
    if (!o || typeof o !== "object") return;
    if (o.key && o.room && o.crop) plan = o;
    else Object.values(o).forEach(find);
  };
  try {
    find(JSON.parse(sent));
  } catch {
    // Not a package.
  }
});

/** Which sheet the shots are on, and where the drawing is on it. */
let sheet = 1;
let place = null;
/** Where the drawing is on the screen. Its dashed frame says so while it is selected; it stays there otherwise. */
async function drawing() {
  const { open, paper } = await page.evaluate((n) => {
    const f = document.querySelector(".pp-preview");
    const o = f.getBoundingClientRect();
    const z = o.width / f.contentWindow.innerWidth;
    const on = (e) => {
      const r = e?.getBoundingClientRect();
      return r && { x: o.x + r.x * z, y: o.y + r.y * z, w: r.width * z, h: r.height * z };
    };
    return { open: on(f.contentDocument.querySelector(".fp-open")), paper: on(f.contentDocument.querySelectorAll(".page")[n]) };
  }, sheet);
  if (open) place = { x: (open.x - paper.x) / paper.w, y: (open.y - paper.y) / paper.h, w: open.w / paper.w, h: open.h / paper.h };
  return { x: paper.x + place.x * paper.w, y: paper.y + place.y * paper.h, w: place.w * paper.w, h: place.h * paper.h, paper };
}
/** A point of the drawing, in millimeters, on the screen. */
async function at(x, y) {
  const b = await drawing();
  const k = UNITS / WIDE;
  return [b.x + (((x + LEFT) * k - plan.crop.x) / plan.crop.width) * b.w, b.y + (((TOP - y) * k - plan.crop.y) / plan.crop.height) * b.h];
}
const click = async (x, y) => {
  const q = await at(x, y);
  await page.mouse.move(q[0] + 2, q[1] + 2);
  await wait(120);
  await page.mouse.click(...q);
  await wait(350);
};
/** How large the sheet is follows the window; the app's own controls keep their size. */
const view = async (width, height = 1000) => {
  await page.setViewportSize({ width, height });
  await wait(700);
};
const tool = async (name) => {
  await page.locator(`[data-tool=${name}]`).click();
  await wait(700);
};
const letGo = async () => {
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Escape");
    await wait(200);
  }
};
const dragBar = async (dy) => {
  const g = await page.locator(".toolbar.over .bar-grip").boundingBox();
  await page.mouse.move(g.x + 4, g.y + 8);
  await page.mouse.down();
  await page.mouse.move(g.x + 4, g.y + 8 + dy, { steps: 3 });
  await page.mouse.up();
  await wait(300);
};
const gotIt = async () => {
  const b = page.getByRole("button", { name: "Got it" });
  if (await b.count()) await b.first().click();
  await wait(300);
};
/** The middle of some points and boxes together. */
const middle = (...all) => {
  const xs = all.flatMap((a) => (Array.isArray(a) ? [a[0]] : [a.x, a.x + a.width]));
  const ys = all.flatMap((a) => (Array.isArray(a) ? [a[1]] : [a.y, a.y + a.height]));
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** The pointer isn't in a screenshot, so it is drawn. */
const pointer = (spot) =>
  page.evaluate((s) => {
    document.getElementById("guide-pointer")?.remove();
    if (!s) return;
    const e = document.createElement("div");
    e.id = "guide-pointer";
    e.style.cssText = `position:fixed;left:${s[0]}px;top:${s[1]}px;z-index:99999;pointer-events:none`;
    e.innerHTML =
      s[2] === "cross"
        ? '<svg width="25" height="25" viewBox="-12.5 -12.5 25 25" style="position:absolute;left:-12.5px;top:-12.5px"><path d="M-10 0H10M0-10V10" stroke="#fff" stroke-width="3.5"/><path d="M-10 0H10M0-10V10" stroke="#111" stroke-width="1.5"/></svg>'
        : '<svg width="22" height="26" viewBox="0 0 22 26" style="position:absolute;left:-2px;top:-2px"><path d="M2 2v18l5-4.6 3.2 7.2 3.4-1.5-3.2-7H17z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.append(e);
  }, spot ?? null);

/** Saves a picture with `center` in its middle. `out` steps back a little when the subject is larger. */
async function shoot(id, center, { spot, out = 1 } = {}) {
  const [w, h] = [W * out, H * out];
  const size = page.viewportSize();
  const [x, y] = [center[0] - w / 2, center[1] - h / 2];
  if (x < 0 || y < 0 || x + w > size.width || y + h > size.height) throw new Error(`${id} is too close to the window's edge to be in the middle`);
  await pointer(spot);
  const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
  await pointer(null);
  const webp = await page.evaluate(
    async ([data, cw, ch]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = Object.assign(document.createElement("canvas"), { width: cw, height: ch });
      const c = canvas.getContext("2d");
      c.imageSmoothingQuality = "high";
      c.drawImage(image, 0, 0, cw, ch);
      return canvas.toDataURL("image/webp", 0.88).split(",")[1];
    },
    [png.toString("base64"), W * DENSITY, H * DENSITY],
  );
  writeFileSync(join(folder, `${id}-${theme}.webp`), Buffer.from(webp, "base64"));
  console.log(id, theme);
}

/** Adds the drawing to a room and shows what can be picked from it. */
const add = async (press) => {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press()]);
  await chooser.setFiles(dxf());
  await page.locator(".fp-offer").first().waitFor({ timeout: 30000 });
  await wait(700);
  await page.locator(".fp-offer").first().click({ force: true });
  await page.mouse.move(5, 5);
  await wait(500);
};
const pickDone = async () => {
  await page.getByRole("button", { name: /^Done/ }).first().click();
  await page.waitForSelector("[data-tool=clean]");
  await wait(1500);
  await drawing();
};

// ── The pictures, in the order they can be made ───────────────────────────
await page.goto(url);
await page.waitForSelector(".dp-rooms");
await wait(700);
{
  // The right pane at its narrowest leaves the sheets the most space.
  const h = await page.locator(".panel-handle.right").boundingBox();
  await page.mouse.move(h.x + h.width / 2, 500);
  await page.mouse.down();
  await page.mouse.move(h.x + 90, 500, { steps: 5 });
  await page.mouse.up();
  await wait(400);
}

// Dropping a file.
const drag = (type) =>
  page.evaluate((kind) => {
    const f = document.querySelector(".pp-preview");
    const { contentDocument: d, contentWindow: w } = f;
    const r = d.querySelectorAll(".page")[1].getBoundingClientRect();
    const files = new w.DataTransfer();
    files.items.add(new w.File(["x"], "Level 2.pdf", { type: "application/pdf" }));
    const over = { bubbles: true, cancelable: true, dataTransfer: files, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    if (kind === "leave") return void d.dispatchEvent(new w.DragEvent("dragleave", { bubbles: true }));
    const target = d.elementFromPoint(over.clientX, over.clientY);
    for (const k of ["dragenter", "dragover"]) target.dispatchEvent(new w.DragEvent(k, over));
  }, type);
await drag("over");
await wait(500);
{
  const line = await page.frameLocator(".pp-preview").getByText("upload it").first().boundingBox();
  const paper = await page.evaluate(() => {
    const f = document.querySelector(".pp-preview").getBoundingClientRect();
    const r = document.querySelector(".pp-preview").contentDocument.querySelectorAll(".page")[1].getBoundingClientRect();
    return f.x + r.x + r.width / 2;
  });
  const c = [paper, line.y + line.height + 4];
  await shoot("add", c, { spot: [c[0] + 40, c[1] + 40], out: 1.2 });
}
await drag("leave");

// Picking rooms.
await view(1130);
await add(() => page.getByRole("button", { name: /^Add floor plan for/ }).first().click());
{
  const plus = await page.locator(".fp-offer").nth(1).boundingBox();
  const c = [plus.x + plus.width / 2, plus.y + plus.height / 2];
  const added = await page.locator(".fp-offer").first().boundingBox();
  // The two rooms go from -150 to 12000 mm; their buttons are in the middle of each.
  const mm = (c[0] - (added.x + added.width / 2)) / (9600 - 3600);
  await shoot("select", [c[0] - (9600 - 5925) * mm, c[1]], { spot: [c[0] + 4, c[1] + 6], out: 1.05 });
}
await pickDone();

// Crop and scale.
await view(1060);
await drawing();
await tool("crop");
{
  const [a, b] = [await at(-150, 4950), await at(7350, -150)];
  await shoot("crop", middle(a, b), { spot: [b[0] + 2, b[1] + 2], out: 1.12 });
}
await letGo();
if (!(await page.locator("[data-tool=scale]").count())) await click(6500, 2500);
await view(1440);
await tool("scale");
await click(900, 0);
await click(1800, 0);
await wait(300);
{
  const typed = await page.locator(".fp-measure").boundingBox();
  await shoot("scale", middle(typed, await at(900, 0), await at(1800, 0)), { out: 1.25 });
}
await letGo();
if (!(await page.locator("[data-tool=clean]").count())) await click(6500, 2500);

// Cleaning up.
await view(1240);
await tool("clean");
{
  const c = await at(3900, 2550);
  await shoot("clean", c, { spot: [c[0] + 70, c[1] + 48] });
}
await page.getByRole("button", { name: "Cancel" }).click();
await wait(900);

// Auto trace.
await view(1060);
await tool("autoTrace");
await wait(1800);
await gotIt();
await dragBar(330);
await shoot("autoTrace", await at(3600, 2400), { out: 1.12 });

// Marking up.
await letGo();
await page.keyboard.press("f");
await wait(400);
await click(3000, 3000);
await wait(700);
{
  const c = await at(3600, 2400);
  await shoot("fill", c, { spot: [c[0] + 30, c[1] + 30], out: 1.05 });
}
await letGo();
await page.keyboard.press("Control+z");
await wait(700);
await view(2000, 1300);
await page.keyboard.press("d");
await wait(300);
await click(2800, 4950);
await click(4400, 4950);
{
  const q = await at(3100, 5350);
  await page.mouse.move(q[0] - 5, q[1]);
  await page.mouse.move(...q);
  await wait(300);
  await shoot("dimension", await at(3600, 5150), { spot: [...q, "cross"] });
}
await letGo();
await view(1700, 1200);
await page.keyboard.press("t");
await wait(300);
await click(2600, 3300);
await page.keyboard.type("Display on this wall");
await wait(400);
{
  const typed = await page.evaluate(() => {
    const f = document.querySelector(".pp-preview");
    const o = f.getBoundingClientRect();
    const r = f.contentDocument.activeElement.getBoundingClientRect();
    return { x: o.x + r.x, y: o.y + r.y, width: r.width, height: r.height };
  });
  await shoot("note", middle(typed));
}
await letGo();
await page.keyboard.press("Control+z");
await wait(500);

// A display going against a wall.
await page.getByText("Flat Panel Display").first().click();
await wait(1200);
{
  const from = await page.evaluate(() => {
    const f = document.querySelector(".pp-preview");
    const o = f.getBoundingClientRect();
    const r = f.contentDocument.querySelectorAll(".page")[1].querySelector("[data-device], .fp-device, .fp-dev").getBoundingClientRect();
    return [o.x + r.x + r.width / 2, o.y + r.y + r.height / 2];
  });
  const to = await at(5600, 4740);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 20, from[1], { steps: 3 });
  await page.mouse.move(to[0], to[1] + 6, { steps: 6 });
  await wait(300);
  await shoot("place", to, { spot: [to[0] + 10, to[1] + 8] });
  await page.mouse.up();
}

// The other room: its layers, then traced by hand.
await letGo();
sheet = 2;
place = null;
await view(1240);
await add(() => page.frameLocator(".pp-preview").getByText("upload it").first().click());
await pickDone();
{
  const c = await at(3900, 2550);
  await page.mouse.dblclick(c[0], c[1] + 80);
  await wait(1200);
  const list = page.locator(".fp-layers");
  await list.scrollIntoViewIfNeeded();
  const check = async (name) => {
    const b = await page.locator(".fp-layer", { hasText: name }).boundingBox();
    await page.mouse.click(b.x + 8, b.y + b.height / 2);
    await page.mouse.move(5, 5);
    await wait(500);
    return [b.x + 12, b.y + b.height / 2 + 2];
  };
  const spot = await check("Furniture");
  await shoot("layers", middle(await list.boundingBox()), { spot, out: 1.07 });
  await check("Text");
}
await page.keyboard.press("Escape");
await wait(900);
await view(1440);
await drawing();
await tool("trace");
await gotIt();
await dragBar(360);

/** The zoomed-in view beside the pointer. */
const lens = () =>
  page.evaluate(() => {
    const f = document.querySelector(".pp-preview");
    const o = f.getBoundingClientRect();
    const r = f.contentDocument.querySelector(".fp-lens").getBoundingClientRect();
    return { x: o.x + r.x, y: o.y + r.y, width: r.width, height: r.height };
  });
const hover = async (x, y, dx = 0, dy = 0) => {
  const q = await at(x, y);
  await page.mouse.move(q[0] + dx - 6, q[1] + dy - 6);
  await page.mouse.move(q[0] + dx, q[1] + dy, { steps: 3 });
  await wait(500);
  return [q[0] + dx, q[1] + dy, "cross"];
};
await click(0, 0);
await click(7200, 0);
{
  const spot = await hover(7200, 4800, -6, 6);
  await shoot("wall", middle([spot[0] + 16, spot[1] - 16], await lens()), { spot });
}
for (const c of [[7200, 4800], [0, 4800], [0, 0]]) await click(...c);
await wait(800);

/** An opening with its first end placed and the pointer on the other. The zoomed-in view is left out, for the opening to be the subject. */
const opening = async (id, name, from, to, center) => {
  const b = page.locator(`[data-tool=${name}]`);
  if ((await b.getAttribute("aria-pressed")) !== "true") await tool(name);
  await click(...from);
  const spot = await hover(...to);
  await page.evaluate(() => (document.querySelector(".pp-preview").contentDocument.querySelector(".fp-lens").style.visibility = "hidden"));
  await shoot(id, await at(...center), { spot });
  await click(...to);
  await wait(600);
};
await dragBar(-260);
await opening("door", "door", [900, -5], [1800, -5], [1350, 400]);
await opening("gap", "gap", [3500, -5], [5000, -5], [4250, 300]);
await dragBar(260);
await opening("window", "window", [2800, 4805], [4400, 4805], [3600, 4700]);
await browser.close();
