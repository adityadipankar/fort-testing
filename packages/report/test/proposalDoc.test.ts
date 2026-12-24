import { describe, expect, it } from "vitest";
import { COVER_PHOTOS, starterTemplateContent, assignCableIds, BomSheetDoc, ProposalDoc, SAMPLE_PRODUCTS, defaultProposalDoc, keepStandard, lockBudget, productLookup, resolvePricing, sampleDesign, setAlternative, surveyOnly, undecided, type RichNode } from "@signal/core";
import { bookletOrder, paginateRich, proposalPricedSnapshot, proposalSums, proposalTiers, renderProposal, richHtml, type ProposalDocInput } from "../src";
import { palette, print } from "@signal/tokens";
import { fadeLayers } from "../src/report";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}${++n}`;
const base = defaultProposalDoc(
  { rooms: [{ id: "r1", hasSketch: true, flowmaps: [{ id: "o1", approved: true, updatedAt: "2026-12-19" }] }] },
  newId,
);
const para = (text: string): RichNode => ({ type: "paragraph", content: [{ type: "text", text }] });
/** The sample flowmap with its BOM created (a flowmap starts with none). */
const withBom = (d = sampleDesign()) => ({ ...d, bom: { name: "Option A BOM", createdAt: "2026-12-01T00:00:00Z" } });
const input = (doc: Partial<ProposalDoc> = {}): ProposalDocInput => ({
  doc: ProposalDoc.parse({ ...base, ...doc }),
  companyName: "Acme AV",
  preparedBy: "Priya",
  project: { name: "Frankfurt HQ Refit", client: "Demo client", site: "Level 4" },
  rooms: { r1: { name: "Conference Room", code: "CR-402", survey: surveyOnly(sampleDesign()) } },
  flowmaps: { o1: { name: "Option A", roomId: "r1", status: "Approved", version: 3, design: withBom() } },
  lookup,
  date: "2026-12-19T08:00:00Z",
});

describe("renderProposal", () => {
  it("draws the default proposal with numbered contents", () => {
    const r = renderProposal(input());
    expect([...new Set(r.pages.map((p) => p.kind))]).toEqual(["cover", "contents", "sketch", "flowmap", "bom", "investment", "acceptance"]);
    expect(r.html).toContain("@page { size: 297mm 210mm");
    const contents = r.pages[1]!.html;
    expect(contents).toContain("<span>Conference Room · Sketch</span><span>03</span>");
    expect(contents).toContain('<div class="stats toc-stats"><div><b>1</b>Room</div><div><b>1</b>Flowmap</div>');
    expect(contents).not.toContain("<span>Summary</span>");
    expect(contents).toContain(`<span>Acceptance</span><span>${String(r.pages.length).padStart(2, "0")}</span>`);
  });

  it("keeps each page just inside the paper on iPhone, so no blank pages come between", () => {
    const page = (r: { html: string }) => [...r.html.matchAll(/\.page \{ width: (\d+)px; height: (\d+)px; \}/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const a4 = page(renderProposal({ ...input(), units: "points" }));
    expect(a4).toHaveLength(1);
    // Lying down, Letter is narrower and taller than A4.
    const letter = page(renderProposal({ ...input({ paper: "Letter" }), units: "points" }));
    expect(letter[0]![0]).toBeLessThan(a4[0]![0]!);
    expect(letter[0]![1]).toBeGreaterThan(a4[0]![1]!);
    expect(page(renderProposal(input()))).toHaveLength(0);
  });

  it("shades a photo cover with flat layers on iPhone, which prints a see-through gradient solid", () => {
    for (const g of [print["cover-shade"], print["cover-fade"]]) {
      const layers = [...fadeLayers(g).matchAll(/(top|bottom):0;height:([\d.]+)%;background:rgba\([\d,]+,([\d.]+)\)/g)].map((m) => ({ side: m[1], h: Number(m[2]), a: Number(m[3]) }));
      const at = (y: number) => 1 - layers.filter((l) => (l.side === "top" ? y < l.h : y > 100 - l.h)).reduce((left, l) => left * (1 - l.a), 1);
      const [top, end] = g === print["cover-shade"] ? [0.25, 0.45] : [0.92, 1];
      expect(at(0.1)).toBeCloseTo(top, 1);
      expect(at(99.9)).toBeCloseTo(end, 1);
      expect(at(40)).toBe(0);
    }
    const cover = { ...base.cover, preset: COVER_PHOTOS[0]!, presetStyle: "photo" as const, imageFit: "full" as const };
    const images = { [`preset:${COVER_PHOTOS[0]}`]: "https://x.test/cover.webp" };
    const shade = (units: "css" | "points") => renderProposal({ ...input({ cover }), images, units }).pages[0]!.html.match(/<div class="shade">(.*?)<\/div>/)![1]!;
    expect(shade("points")).toContain("rgba(6,28,41");
    expect(shade("css")).toBe("");
  });

  it("draws room sketches like the app's canvas: pale teal areas with a dashed outline", () => {
    const svg = renderProposal(input()).pages.find((p) => p.kind === "sketch")!.html.match(/<svg xmlns[\s\S]*?<\/svg>/)![0];
    expect(svg).toContain(`fill="${palette.neutral[200]}"`);
    expect(svg).toContain(`stroke="${palette.neutral[400]}" stroke-width="1" stroke-dasharray=`);
  });

  it("draws a blank page someone added as an empty page with no header and no contents line", () => {
    const blocks = [...base.blocks];
    blocks.splice(1, 0, { id: "blank1", kind: "blank" });
    const r = renderProposal(input({ blocks }));
    const page = r.pages.find((p) => p.blockId === "blank1")!;
    expect(page.kind).toBe("blank");
    expect(page.html).not.toContain('class="hd"');
    expect(page.html).toContain('data-block="blank1"');
    expect(r.pages[1]!.html).not.toContain("Blank");
    // It counts as a page: the sketch after it moves from page 3 to page 4.
    expect(r.pages[1]!.html).toContain("<span>Conference Room · Sketch</span><span>04</span>");
  });

  it("never moves a blank page someone added to a right-hand page in a booklet", () => {
    const blocks = [...base.blocks];
    blocks.splice(2, 0, { id: "blank1", kind: "blank" });
    const r = renderProposal(input({ blocks, booklet: true, sectionsOnRight: true }));
    const at = r.pages.findIndex((p) => p.blockId === "blank1");
    expect(r.pages[at - 1]!.kind).not.toBe("blank");
    expect(r.pages.length % 4).toBe(0);
  });

  it("fills the cover with a built-in picture, text on top, and rejects unknown pictures", () => {
    const cover = { ...base.cover, preset: "auditorium" as const, imageFit: "full" as const };
    const r = renderProposal({ ...input({ cover }), images: { "preset:auditorium": "https://app.test/proposal-covers/auditorium.webp" } });
    const page = r.pages[0]!.html;
    expect(page).toContain('class="page cover-full"');
    expect(page).toContain('<div class="fig" style="inset:0"><img src="https://app.test/proposal-covers/auditorium.webp"');
    expect(page).toContain('class="shade"');
    expect(page).toContain("<h1>");
    expect(r.html).toContain("margin: 0;");
    expect(() => ProposalDoc.parse({ ...base, cover: { ...base.cover, preset: "spaceship" } })).toThrow();
  });

  it("draws a hand-sketched cover with dark type, and an uploaded picture over it with white type", () => {
    const images = { "preset:classroom-sketch": "https://app.test/c-sketch.webp", "proposals/p1/x.png": "https://app.test/x.png" };
    const cover = { ...base.cover, preset: "classroom" as const, presetStyle: "sketch" as const, imageFit: "full" as const };
    const page = renderProposal({ ...input({ cover }), images }).pages[0]!.html;
    expect(page).toContain('class="page cover-full cover-sketch"');
    expect(page).toContain("https://app.test/c-sketch.webp");
    const own = renderProposal({ ...input({ cover: { ...cover, imageKey: "proposals/p1/x.png" } }), images }).pages[0]!.html;
    expect(own).toContain('class="page cover-full"');
  });

  it("puts an abstract cover's title in dark type without a shade", () => {
    const cover = { ...base.cover, preset: "waves-misty-teal" as const, imageFit: "full" as const };
    const page = renderProposal({ ...input({ cover }), images: { "preset:waves-misty-teal": "https://app.test/w.webp" } }).pages[0]!.html;
    expect(page).toContain('class="page cover-full cover-abstract"');
    expect(page).toContain("https://app.test/w.webp");
  });

  it("shows a text page's own background, built in or uploaded, and leaves the rest on plain paper", () => {
    const text = (id: string, background?: unknown) => ({ id, kind: "text" as const, title: id, body: { type: "doc", content: [para("We start on site.")] }, background }) as ProposalDoc["blocks"][number];
    const blocks = [...base.blocks, text("plain"), text("wave", { preset: "waves-sage-teal" }), text("sketch", { preset: "classroom", presetStyle: "sketch" }), text("own", { imageKey: "proposals/p1/bg.png" })];
    const images = { "preset:waves-sage-teal": "https://app.test/w.webp", "preset:classroom-sketch": "https://app.test/c.webp", "proposals/p1/bg.png": "https://app.test/bg.png" };
    const { pages } = renderProposal({ ...input({ blocks }), images });
    const behind = pages.flatMap((p) => p.html.match(/<img class="backdrop" src="([^"]*)"/)?.[1] ?? []);
    expect(behind).toEqual(["https://app.test/w.webp", "https://app.test/c.webp", "https://app.test/bg.png"]);
    expect(pages.filter((p) => p.html.includes('class="backdrop"')).map((p) => p.blockId)).toEqual(["wave", "sketch", "own"]);
    expect(() => ProposalDoc.parse({ ...base, blocks: [text("bad", { preset: "spaceship" })] })).toThrow();
  });

  it("keeps the cover title and the line above it in the case they were typed", () => {
    const r = renderProposal(input({ cover: { ...base.cover, title: "Boardroom Refit, Phase 2", subtitle: "Proposal for Demo client" } }));
    expect(r.pages[0]!.html).toContain("<h1>Boardroom Refit, Phase 2</h1>");
    expect(r.pages[0]!.html).toContain('<div class="code">Proposal for Demo client</div>');
    expect(r.head).not.toMatch(/\.cover-title h1 \{[^}]*uppercase/);
    expect(r.head).not.toMatch(/\.cover-title \.code \{[^}]*uppercase/);
    expect(r.head).not.toMatch(/\.big \{[^}]*uppercase/);
    expect(r.head).not.toMatch(/\.rich h[234] \{[^}]*uppercase/);
  });

  it("puts a linked Made with Rigg footer on inside pages only for the free plan", () => {
    const blocks = [...base.blocks];
    blocks.splice(2, 0, { id: "blank1", kind: "blank" });
    const free = renderProposal({ ...input({ blocks }), madeWith: true });
    const footer = '<a class="made" href="https://rigg.design">Made with Rigg</a>';
    expect(free.pages[0]!.html).not.toContain(footer); // cover
    expect(free.pages.find((p) => p.kind === "blank")!.html).not.toContain(footer);
    for (const p of free.pages.filter((p) => p.kind !== "cover" && p.kind !== "blank")) expect(p.html).toContain(footer);
    expect(renderProposal(input({ blocks })).html).not.toContain("Made with Rigg");
  });

  it("draws the contents page with no picture and the list across half the page", () => {
    for (const orientation of ["landscape", "portrait"] as const) {
      const contents = renderProposal(input({ orientation })).pages.find((p) => p.kind === "contents")!.html;
      expect(contents).not.toContain("<svg");
      expect(contents).not.toContain("<img");
      expect(contents).toContain('<h2 class="big">Contents &amp; Summary</h2>');
      expect(contents).toMatch(/left:50%;right:7mm;top:[^"]*"><div class="stats toc-stats">.*<\/div><div class="toc">/s);
    }
  });

  it("drops the separate summary page from a proposal that has contents", () => {
    const old = ProposalDoc.parse({ ...base, blocks: [{ id: "c", kind: "contents" }, { id: "s", kind: "summary" }, { id: "i", kind: "investment" }] });
    expect(old.blocks.map((b) => b.kind)).toEqual(["contents", "investment"]);
    const alone = ProposalDoc.parse({ ...base, blocks: [{ id: "s", kind: "summary" }] });
    expect(alone.blocks.map((b) => b.kind)).toEqual(["summary"]);
  });

  it("prints a drawing page's own note, escaped, in place of the default", () => {
    const blocks = base.blocks.map((b) => (b.kind === "sketch" || b.kind === "flowmap" ? { ...b, note: "Ceiling <void> & risers\nsee photos" } : b));
    const r = renderProposal(input({ blocks }));
    for (const kind of ["sketch", "flowmap"] as const) {
      const html = r.pages.find((p) => p.kind === kind)!.html;
      expect(html).toContain('<p class="dnote">Ceiling &lt;void&gt; &amp; risers\nsee photos</p>');
    }
    const plain = renderProposal(input()).pages.find((p) => p.kind === "flowmap")!.html;
    expect(plain).toContain("<p class=\"dnote\">Each area is a column of devices");
  });

  it("leaves hidden text off a drawing page and gives the drawing the room", () => {
    const blocks = base.blocks.map((b) => (b.kind === "sketch" || b.kind === "flowmap" ? { ...b, note: "Secret note", hide: ["note" as const] } : b));
    const r = renderProposal(input({ blocks }));
    for (const kind of ["sketch", "flowmap"] as const) expect(r.pages.find((p) => p.kind === kind)!.html).not.toContain("Secret note");
    const bare = base.blocks.map((b) => (b.kind === "sketch" ? { ...b, hide: ["note" as const, "legend" as const, "kind" as const] } : b));
    const sketch = renderProposal(input({ blocks: bare })).pages.find((p) => p.kind === "sketch")!.html;
    expect(sketch).not.toContain("dcol");
    expect(sketch).not.toContain('class="dkind"');
    expect(sketch).toContain('class="fig" style="left:7mm;');
  });

  it("draws the split cover: the picture on one half, the title and details on the other", () => {
    for (const orientation of ["landscape", "portrait"] as const) {
      const cover = renderProposal({
        ...input({ orientation, cover: { ...base.cover, template: "split", preset: "meeting-room" } }),
        images: { "preset:meeting-room": "https://example.test/meeting.webp" },
      }).pages[0]!.html;
      expect(cover).toContain('class="fig split-img"');
      expect(cover).toContain('<img src="https://example.test/meeting.webp"');
      expect(cover).toContain("<h1>Frankfurt HQ Refit</h1>");
      expect(cover).toContain(orientation === "landscape" ? "left:0;width:50%" : "top:50%");
    }
  });

  it("puts the title, the words and both signatures on the left, and the studio's name bottom right", () => {
    for (const orientation of ["landscape", "portrait"] as const) {
      const page = renderProposal({ ...input({ orientation }), companyName: "Northline AV", preparedBy: "Maya Rao" }).pages.at(-1)!;
      expect(page.kind).toBe("acceptance");
      const order = ["<h2 class=\"big\">Acceptance</h2>", "By signing below", "Accepted for Demo client", "Prepared by", "Maya Rao", "class=\"wordmark\""].map((s) => page.html.indexOf(s));
      expect(order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1]!))).toBe(true);
      expect(page.html).toContain(">Northline AV</div>");
      expect(page.html).toContain(orientation === "landscape" ? "left:7mm;width:" : "left:7mm;right:7mm");
    }
    const noClient = renderProposal({ ...input(), project: { ...input().project, client: "" } }).pages.at(-1)!.html;
    expect(noClient).toContain("Accepted for the client");
  });

  it("prints the header and footer parts that are switched on, on every page", () => {
    const part = (kind: string, text = "", show = true) => ({ show, kind, text });
    const at = (over: object) => renderProposal({ ...input(over), companyName: "Northlight AV", companyWebsite: "northlight.example" });
    const r = at({ header: { left: part("company"), middle: part("custom", " Draft <2> {page} "), right: part("year", "", false) }, footer: { website: true, other: part("page") } });
    const total = r.pages.length;
    const last = r.pages.at(-1)!.html;
    expect(last).toContain('<div class="hd"><span>Northlight AV</span><span class="mid">Draft &lt;2&gt; {page}</span><span></span></div>');
    expect(last).toContain('<div class="ft"><span><a class="site-link" href="https://northlight.example"');
    expect(last).toContain(`<span class="end">Page ${total} of ${total}</span>`);
    // The cover takes the header's ends, without a page number, and no footer.
    expect(r.pages[0]!.html).toContain('<div class="hd"><span>Northlight AV</span><span></span><span></span></div>');
    expect(r.pages[0]!.html).not.toContain('class="ft"');
    expect(at({ header: { left: part("page"), middle: part("section"), right: part("client") } }).pages[0]!.html).toContain('<div class="hd"><span></span><span></span><span>Demo client</span></div>');
    // Nothing to print, no footer: everything off, or only an empty custom text.
    for (const footer of [undefined, { website: false, other: part("page", "", false) }, { website: false, other: part("custom", " ") }])
      expect(at({ footer }).pages.some((p) => p.html.includes('class="ft"'))).toBe(false);
  });

  it("prints the terms under the valid until date, and gives long terms the right half in landscape", () => {
    const words = (n: number) => ({ type: "doc", content: Array.from({ length: n }, () => ({ type: "paragraph", content: [{ type: "text", text: "Payment is due within thirty days of each invoice. ".repeat(4) }] })) });
    const page = (over: object) => renderProposal(input({ validUntil: "2027-01-31", ...over })).pages.at(-1)!.html;
    for (const html of [page({}), page({ terms: words(1) }), page({ orientation: "portrait" })]) {
      expect(html).not.toContain("accept-terms");
      const order = ["Valid until", "<h3>Terms</h3>", 'class="signs"'].map((s) => html.indexOf(s));
      expect(order[0]).toBeGreaterThan(-1);
      expect(order[1]).toBeGreaterThan(order[0]!);
      expect(order[2]).toBeGreaterThan(order[1]!);
    }
    expect(page({ terms: words(12) })).toContain("accept-terms");
    // One very long paragraph counts as long too.
    const long = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Payment is due within thirty days of each invoice. ".repeat(60) }] }] };
    expect(page({ terms: long })).toContain("accept-terms");
  });

  it("prints the team's legal name and address under its name on the acceptance page", () => {
    const at = (over: object, more: object = {}) =>
      renderProposal({ ...input(over), companyName: "Northlight", companyLegalName: "Northlight AV Ltd", companyAddress: "14 Harbour Street\n\nLondon <E14>", companyWebsite: "northlight.example", ...more }).pages.at(-1)!.html;
    expect(at({})).toContain('>Northlight</div><div class="studio-lines"><div>Northlight AV Ltd</div><div>14 Harbour Street</div><div>London &lt;E14&gt;</div><div><a class="site-link"');
    expect(at({ orientation: "portrait" })).toContain("<div>14 Harbour Street, London &lt;E14&gt;</div>");
    // The same name isn't printed twice, unless a logo stands in for it.
    expect(at({}, { companyName: "Northlight AV Ltd" })).not.toContain("<div>Northlight AV Ltd</div><div>14");
    expect(at({}, { companyName: "Northlight AV Ltd", companyLogo: "https://bucket.test/l.png" })).toContain("<div>Northlight AV Ltd</div><div>14");
    expect(renderProposal(input()).pages.at(-1)!.html).not.toContain("studio-lines");
  });

  it("links the team's website on the cover and the acceptance page, and leaves it out when there is none", () => {
    const link = '<a class="site-link" href="https://northlight.example/" target="_blank" rel="noopener noreferrer">northlight.example</a>';
    const r = renderProposal({ ...input(), companyName: "Northlight AV", companyWebsite: "https://northlight.example/" });
    expect(r.pages[0]!.html).toContain(link);
    expect(r.pages.at(-1)!.html).toContain(link);
    expect(renderProposal({ ...input(), companyWebsite: "northlight.example" }).pages[0]!.html).toContain('href="https://northlight.example"');
    expect(renderProposal(input()).pages.some((p) => p.html.includes("site-link"))).toBe(false);
  });

  it("shows the team's logo bottom right of the acceptance page in place of its name, and who accepted online", () => {
    const page = renderProposal({
      ...input(),
      companyName: "Northline AV",
      companyLogo: "https://bucket.test/teams/t1/logo-1.png?signed&x=1",
      accepted: { name: "Dana Reyes", at: "2026-12-21T02:00:00Z" },
    }).pages.at(-1)!.html;
    expect(page).toContain('<img class="logo" src="https://bucket.test/teams/t1/logo-1.png?signed&amp;x=1" alt="Northline AV"');
    expect(page).not.toContain('class="wordmark"');
    expect(page).toContain("Dana Reyes");
    expect(page).toContain("Signed online by Dana Reyes");
  });

  it("puts the team's logo in the header of every page but blank ones, and leaves headers alone without one", () => {
    const blocks = [...base.blocks, { id: "b0", kind: "blank" as const }];
    for (const template of ["classic", "split"] as const) {
      const r = renderProposal({ ...input({ blocks, cover: { ...base.cover, template } }), companyLogo: "https://bucket.test/logo.png" });
      for (const p of r.pages) expect(p.html.split('class="hd-logo"').length - 1, `${template} ${p.label}`).toBe(p.kind === "blank" ? 0 : 1);
    }
    expect(renderProposal(input({ blocks })).html).not.toContain('class="hd-logo"');
  });

  it("shows each product line's brand logo ahead of the item, and none without a logo address", () => {
    const bom = (i: ProposalDocInput) => renderProposal(i).pages.filter((p) => p.kind === "bom").map((p) => p.html).join("");
    const html = bom({ ...input(), brandLogos: "https://app.test/brand-logos/" });
    expect(html).toMatch(/<div class="branded"><img class="brand-logo( dark)?" src="https:\/\/app\.test\/brand-logos\/[a-z0-9-]+\.svg" alt="">/);
    // Every line has the slot, so the names stay in a column.
    expect(html.split('class="branded"').length).toBe(html.split('<td class="ink">').length);
    expect(bom(input())).not.toContain("branded");
  });

  it("shows a name tile for a maker with no logo, and an empty slot for a line with no brand", () => {
    const design = withBom();
    const [a, b, c] = design.objects.slice(0, 3).map((o, i) => ({ ...o, id: `x${i}`, ref: `X${i}`, productId: `q${i}` }));
    const as = (i: number, brand: string) => ({ ...SAMPLE_PRODUCTS[0]!, id: `q${i}`, brand, model: `M${i}`, name: "Thing" });
    const html = (brands: string[]) => {
      const products = Object.fromEntries(brands.map((x, i) => [`q${i}`, as(i, x)]));
      const flowmaps = { o1: { name: "Option A", roomId: "r1", design: { ...design, objects: [a!, b!, c!].slice(0, brands.length), racks: [], products, connections: [] } } };
      return renderProposal({ ...input(), flowmaps, brandLogos: "https://app.test/brand-logos/" }).pages.filter((p) => p.kind === "bom").map((p) => p.html).join("");
    };
    const mixed = html(["Shure", "<cme AV", ""]);
    expect(mixed).toContain('src="https://app.test/brand-logos/shure.svg"');
    expect(mixed).toContain('<span class="name-tile">&lt;C</span>');
    expect(mixed).toContain('<div class="branded"><span></span>');
    // A table where no maker has a logo still shows their tiles.
    expect(html(["Acme"])).toContain('<span class="name-tile">AC</span>');
    expect(html([""])).not.toContain("branded");
  });

  it("runs a long bill of materials on to more pages, with no more rows than the paper holds", () => {
    const design = withBom();
    const objects = Array.from({ length: 60 }, (_, i) => ({ ...design.objects[i % design.objects.length]!, id: `x${i}`, ref: `X${i}`, productId: `q${i}` }));
    const products = Object.fromEntries(objects.map((o, i) => [o.productId, { ...SAMPLE_PRODUCTS[i % SAMPLE_PRODUCTS.length]!, id: o.productId }]));
    const flowmaps = { o1: { name: "Option A", roomId: "r1", design: { ...design, objects, products, connections: [] } } };
    const pages = renderProposal({ ...input(), flowmaps }).pages.filter((p) => p.kind === "bom");
    // A4 landscape is 210mm high and a row just under 10mm; the table starts at 62mm on the first page and 16mm after.
    pages.forEach((p, i) => expect(p.html.split('<td class="ink">').length - 1, p.label).toBeLessThanOrEqual(i === 0 ? 13 : 18));
  });

  it("gives drawings the full width in portrait, with the legend and note in a band underneath", () => {
    const r = renderProposal(input({ orientation: "portrait" }));
    for (const kind of ["sketch", "flowmap"]) {
      const html = r.pages.find((p) => p.kind === kind)!.html;
      expect(html).toContain('class="abs side dcol band both"');
      expect(html).toContain('class="fig" style="left:7mm;');
    }
  });

  it("uses any paper size", () => {
    for (const [paper, size] of [["A5", "148mm 210mm"], ["A3", "297mm 420mm"], ["Letter", "215.9mm 279.4mm"]] as const) {
      const r = renderProposal(input({ paper, orientation: "portrait" }));
      expect(r.html).toContain(`@page { size: ${size}`);
    }
  });

  it("draws text pages from rich text, escaped, and runs long text onto more pages", () => {
    const body: RichNode = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Scope <b>" }] }, ...Array.from({ length: 60 }, (_, i) => para(`Paragraph ${i} `.repeat(30)))] };
    const r = renderProposal(input({ blocks: [{ id: "t1", kind: "text", title: "Introduction", body }, ...base.blocks] }));
    const text = r.pages.filter((p) => p.kind === "text");
    expect(text.length).toBeGreaterThan(1);
    expect(text[0]!.html).toContain("Scope &lt;b&gt;");
    expect(text[0]!.html).not.toContain("<b>");
  });

  it("drops unknown nodes and unsafe links", () => {
    const html = richHtml({ type: "doc", content: [{ type: "script", content: [] }, { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] });
    expect(html).toBe("<p>x</p>");
  });

  it("pads a booklet to a multiple of four with sections on right-hand pages", () => {
    const r = renderProposal(input({ booklet: true, sectionsOnRight: true }));
    expect(r.pages.length % 4).toBe(0);
    expect(r.pages[1]!.kind).toBe("blank");
    r.pages.forEach((p, i) => {
      if (p.blockId && r.pages[i - 1]?.blockId !== p.blockId) expect(i % 2).toBe(0);
    });
  });

  it("orders pages for folding", () => {
    expect(bookletOrder(8)).toEqual([[7, 0], [1, 6], [5, 2], [3, 4]]);
    const r = renderProposal({ ...input({ booklet: true, orientation: "portrait" }), layout: "spreads" });
    expect(r.html.match(/class="sheet"/g)!.length).toBe(r.pages.length / 2);
  });

  it("leaves out blocks whose flowmap is gone", () => {
    const r = renderProposal({ ...input(), flowmaps: {} });
    expect(r.pages.some((p) => p.kind === "bom")).toBe(false);
  });

  it("splits lists across pages", () => {
    const list: RichNode = { type: "doc", content: [{ type: "bulletList", content: Array.from({ length: 80 }, () => ({ type: "listItem", content: [para("item")] })) }] };
    expect(paginateRich(list, 100, 100, 100).length).toBeGreaterThan(1);
  });
});

describe("signed acceptance and change orders", () => {
  it("prints the terms, the expiry date and the typed signature with initials", () => {
    const terms: RichNode = { type: "doc", content: [para("Payment 50% upfront, balance on handover.")] };
    const page = renderProposal({
      ...input({ validUntil: "2027-01-31", terms }),
      accepted: { name: "Dana Reyes", initials: "DR", signature: "Dana Reyes", at: "2026-12-21T02:00:00Z" },
    }).pages.at(-1)!.html;
    expect(page).toContain("Valid until Jan 31, 2027");
    expect(page).toContain("Payment 50% upfront, balance on handover.");
    expect(page).toContain('<div class="name signature">Dana Reyes</div>');
    expect(page).toContain("Signed online by Dana Reyes · DR");
    expect(page).toContain("Date · Dec 21, 2026");
    const plain = renderProposal(input()).pages.at(-1)!.html;
    expect(plain).toContain("Changes after acceptance are agreed by change order.");
    expect(plain).not.toContain("Valid until");
  });

  it("draws a change order page against the accepted prices", () => {
    const accepted = proposalPricedSnapshot(input());
    // After acceptance: one line doubled, one dropped.
    const design = withBom();
    const first = accepted.groups[0]!.lines[0]!;
    const drop = accepted.groups[0]!.lines.find((l) => l.productId !== first.productId)!;
    design.objects = design.objects.filter((o) => o.productId !== drop.productId);
    const changed = { ...input({ blocks: [...base.blocks, { id: "co1", kind: "changeOrder" }] }) };
    changed.flowmaps = { o1: { ...changed.flowmaps.o1!, design } };
    changed.acceptances = [{ id: "acc1", name: "Dana Reyes", at: "2026-12-21T02:00:00Z", snapshot: accepted }];
    const r = renderProposal(changed);
    const page = r.pages.find((p) => p.kind === "changeOrder")!;
    expect(page.label).toBe("Change order 1");
    expect(page.html).toContain("Changes since Dana Reyes accepted this proposal on Dec 21, 2026");
    expect(page.html).toContain("Removed");
    expect(page.html).toContain(`Accepted total · Dec 21, 2026`);
    expect(page.html).toContain("New total");
    expect(page.html).toMatch(/-\$[\d,]+\.\d\d/);
    expect(r.pages[1]!.html).toContain("<span>Change order 1</span>");
  });

  it("says there is nothing to compare before any acceptance", () => {
    const r = renderProposal(input({ blocks: [...base.blocks, { id: "co1", kind: "changeOrder" }] }));
    const page = r.pages.find((p) => p.kind === "changeOrder")!;
    expect(page.label).toBe("Change order");
    expect(page.html).toContain("Nothing to compare yet.");
  });
});

describe("proposal revisions", () => {
  it("prints the revision table on the first contents page, newest first", () => {
    const revisions = [
      { id: "r1", rev: "1", date: "2026-12-01", description: "First issue", by: "Asha" },
      { id: "r2", rev: "2", date: "2026-12-18", description: "Second issue", by: "Asha" },
    ];
    const r = renderProposal(input({ revisions }));
    const contents = r.pages.find((p) => p.kind === "contents")!.html;
    expect(contents).toContain("Revisions");
    expect(contents.indexOf("Second issue")).toBeLessThan(contents.indexOf("First issue"));
    expect(renderProposal(input()).pages.find((p) => p.kind === "contents")!.html).not.toContain("prevs");
  });
});

describe("BOMs as the proposal's source", () => {
  const sheet = {
    name: "Cabling and services",
    doc: BomSheetDoc.parse({
      sections: [
        {
          id: "bs1",
          name: "Services",
          items: [
            { id: "bi1", name: "Programming", quantity: 2, unitPrice: { amount: 50_000, currency: "USD" } },
            { id: "bi2", name: "Shipping", quantity: 1, unitPrice: { amount: 12_500, currency: "USD" } },
          ],
        },
      ],
    }),
  };
  const withSheet = (blocks: ProposalDoc["blocks"]) => ({ ...input({ blocks }), bomSheets: { sh1: sheet } });

  it("draws a BOM sheet like a flowmap's BOM and prices it with the rest", () => {
    const blocks = [...base.blocks.filter((b) => b.kind !== "acceptance"), { id: "s1", kind: "bomSheet" as const, sheetId: "sh1" }];
    const r = renderProposal(withSheet(blocks));
    const page = r.pages.find((p) => p.kind === "bomSheet")!;
    expect(page.label).toBe("Bill of materials · Cabling and services");
    expect(page.html).toContain("Programming");
    expect(page.html).toContain("Total, Cabling and services");
    expect(page.html).toContain("$1,125.00");
    const investment = r.pages.find((p) => p.kind === "investment")!.html;
    expect(investment).toContain("Cabling and services");
    const snap = proposalPricedSnapshot(withSheet(blocks));
    expect(snap.groups.map((g) => g.optionId)).toEqual(["o1", "sh1"]);
    const flowOnly = proposalPricedSnapshot(input());
    expect(snap.total!.amount - flowOnly.total!.amount).toBe(112_500);
    // A sheet that's gone (deleted, or linked back to its flowmap) is left out.
    expect(renderProposal({ ...withSheet(blocks), bomSheets: {} }).pages.some((p) => p.kind === "bomSheet")).toBe(false);
  });

  it("keeps a BOM page priced from the flowmap when it has no linked BOM", () => {
    const linked = renderProposal(input());
    const noBom = input();
    noBom.flowmaps.o1!.design = { ...noBom.flowmaps.o1!.design, bom: null };
    const r = renderProposal(noBom);
    const page = r.pages.find((p) => p.kind === "bom")!;
    expect(page.label).toMatch(/^Bill of materials · Conference Room · Option A/);
    expect(page.html).not.toContain("No BOM");
    // Same table, same prices: existing proposals don't change.
    expect(page.html).toBe(linked.pages.find((p) => p.kind === "bom")!.html);
    expect(proposalPricedSnapshot(noBom)).toEqual(proposalPricedSnapshot(input()));
    expect(r.pages.find((p) => p.kind === "investment")!.html).not.toContain("No bills of materials in this proposal.");
  });

  it("explains a flowmap's cable bundles in its legend: every key on the drawing, every cable in it", () => {
    for (const template of ["starter:auditorium", "starter:retail-sports-bar"])
      for (const orientation of ["landscape", "portrait"] as const) {
        const design = assignCableIds(starterTemplateContent(template, newId)!.flowmaps[0]!.design);
        const pages = renderProposal({ ...input({ orientation }), flowmaps: { o1: { name: "Option A", roomId: "r1", design } } }).pages.filter((x) => x.kind === "flowmap");
        const drawing = pages[0]!.html;
        const onDrawing = [...drawing.matchAll(/>(B\d+)(?: · [^<]*)?<\/text>/g)].map((m) => m[1]!);
        // A list too long for the page goes on, in full, to the next.
        const list = pages.length > 1 ? pages.slice(1).map((x) => x.html).join("") : drawing;
        const listed = [...list.matchAll(/<(?:span class="ref"|td class="ink")>(B\d+)</g)].map((m) => m[1]!);
        expect(listed.length).toBeGreaterThan(5);
        expect(new Set(onDrawing)).toEqual(new Set(listed));
        expect(list).toMatch(/C-\d+(–C-\d+)?.* · /);
      }
  });

  it("leaves a flowmap's legend off when asked, with cable IDs back on the bundles", () => {
    const design = assignCableIds(starterTemplateContent("starter:auditorium", newId)!.flowmaps[0]!.design);
    const blocks = base.blocks.map((b) => (b.kind === "flowmap" ? { ...b, hide: ["legend" as const] } : b));
    const page = renderProposal({ ...input({ blocks }), flowmaps: { o1: { name: "Option A", roomId: "r1", design } } }).pages.find((x) => x.kind === "flowmap")!.html;
    expect(page).not.toContain("Legend");
    expect(page).not.toMatch(/>B1 · /);
    expect(page).toMatch(/ × [^<]* · C-\d+/);
  });

  it("draws a flowmap's cable schedule and rack layout", () => {
    const r = renderProposal(input({ blocks: [{ id: "c1", kind: "cables", optionId: "o1" }, { id: "k1", kind: "racks", optionId: "o1" }] }));
    const cables = r.pages.find((p) => p.kind === "cables")!;
    expect(cables.label).toBe("Cable schedule · Conference Room · Option A");
    expect(cables.html).toContain("C-001");
    const racks = r.pages.find((p) => p.kind === "racks")!;
    expect(racks.label).toBe("Rack layout · Conference Room · Option A");
    expect(racks.html).toContain("RK-01 Main Rack");
    expect(racks.html).toContain("<svg");
  });
});

describe("alternatives for one room", () => {
  const two = (doc: Partial<ProposalDoc> = {}) => {
    const i = input({ blocks: [...base.blocks, { id: "alt", kind: "bom", optionId: "o2" }], ...doc });
    const cheap = withBom();
    cheap.objects = cheap.objects.slice(0, 2);
    i.flowmaps = { ...i.flowmaps, o2: { name: "Option B", roomId: "r1", design: cheap } };
    return i;
  };
  const total = (i: ProposalDocInput) => proposalPricedSnapshot(i).total!.amount;
  const only = (i: ProposalDocInput, id: string) => total({ ...i, flowmaps: { [id]: i.flowmaps[id]! } });

  it("counts one flowmap per room, the first unless another is picked", () => {
    const i = two();
    expect(only(i, "o1")).not.toBe(only(i, "o2"));
    expect(total(i)).toBe(only(i, "o1"));
    const b = two({ inTotal: { r1: ["o2"] } });
    expect(total(b)).toBe(only(b, "o2"));
    const both = two({ inTotal: { r1: ["o1", "o2"] } });
    expect(total(both)).toBe(only(i, "o1") + only(i, "o2"));
    // A pick that has left the proposal falls back to the first.
    expect(total(two({ inTotal: { r1: ["gone"] } }))).toBe(only(i, "o1"));
  });

  it("marks the alternative on the Investment page and on its BOM page", () => {
    const pages = renderProposal(two()).pages;
    const inv = pages.find((p) => p.kind === "investment")!.html;
    expect(inv).toContain("Option B · Alternative");
    expect(inv).not.toContain("Option A · Alternative");
    expect(pages.find((p) => p.blockId === "alt")!.html).toContain("It is an alternative");
    expect(renderProposal(input()).pages.find((p) => p.kind === "investment")!.html).not.toContain("lternative");
  });

  it("never moves a total the client signed, even one that added both", () => {
    const signed = proposalPricedSnapshot(two({ inTotal: { r1: ["o1", "o2"] } }));
    const acceptances = [{ id: "a1", name: "Dana", at: "2026-12-21T00:00:00Z", snapshot: signed }];
    expect(total({ ...two(), acceptances })).toBe(signed.total!.amount);
  });

  it("prices two rooms with one flowmap each as before", () => {
    const i = two();
    i.rooms = { ...i.rooms, r2: { ...i.rooms.r1!, name: "Lobby" } };
    i.flowmaps.o2 = { ...i.flowmaps.o2!, roomId: "r2" };
    expect(total(i)).toBe(only(i, "o1") + only(i, "o2"));
  });
});

describe("a discount", () => {
  const investment = (i: ProposalDocInput) => renderProposal(i).pages.find((p) => p.kind === "investment")!.html;
  it("prints the steps to the total, and only then", () => {
    expect(investment(input())).not.toContain("discount");
    const i = input({ discount: { kind: "percent", value: 12.5 } });
    const html = investment(i);
    expect(html).toContain("Before discount");
    expect(html).toContain("Discount (12.5%)");
    const sums = proposalSums(i)!;
    expect(sums.total.amount).toBe(sums.discount!.before.amount - sums.discount!.amount.amount);
    expect(proposalPricedSnapshot(i).total).toEqual(sums.total);
    // What it costs doesn't move, so the margin takes all of it.
    expect(proposalSums(input())!.margin.amount - sums.margin.amount).toBe(sums.discount!.amount.amount);
  });
});

describe("budget tiers side by side", () => {
  const tiered = (doc: Partial<ProposalDoc> = {}, price = 100_000, settled = true) => {
    const i = input(doc);
    const d = withBom();
    const device = d.objects.find((o) => o.productId && !d.connections.some((c) => c.from.objectId === o.id || c.to.objectId === o.id)) ?? d.objects.find((o) => o.productId)!;
    const base = lookup(device.productId!)!;
    const alt = { ...base, id: "pd_alt", brand: "Acme", model: "Grand 900", unitPrice: { amount: price, currency: "USD" } };
    const design = setAlternative({ ...d, products: { ...d.products, [base.id]: base } }, base.id, "premium", alt);
    // The other devices stay the same in Premium, unless nobody decided that yet.
    i.flowmaps = { o1: { ...i.flowmaps.o1!, design: settled ? keepStandard(design, "premium", ...undecided(design, "premium").map((n) => n.productId)) : design } };
    return i;
  };
  const page = (i: ProposalDocInput) => renderProposal(i).pages.find((p) => p.label.startsWith("Budget tiers"))?.html;

  it("compares the tiers in use, only when asked", () => {
    expect(page(tiered())).toBeUndefined();
    const i = tiered({ budgetTiers: { show: true, recommended: "premium" } });
    const html = page(i)!;
    expect(html).toContain("Premium<span class=\"tag\">Recommended</span>");
    expect(html).toContain("Acme Grand 900");
    // No device has an Essential alternative, so it isn't a tier of this proposal.
    expect(html).not.toContain("Essential");
    // The proposal's own total stays what's on the drawing.
    expect(proposalPricedSnapshot(i).total).toEqual(proposalPricedSnapshot(tiered()).total);
    expect(proposalTiers(i)!.tiers.map((t) => t.tier.id)).toEqual(["standard", "premium"]);
  });

  it("draws kinds of device, not products, until the client approves a budget", () => {
    const flowmap = (i: ProposalDocInput) => renderProposal(i).pages.find((p) => p.kind === "flowmap")!.html;
    const i = tiered();
    const design = i.flowmaps.o1!.design;
    const names = (d: typeof design) => [...new Set(d.objects.flatMap((o) => (o.productId ? [(d.products[o.productId] ?? lookup(o.productId))!.model] : [])))].filter((m) => m.length > 4);
    expect(names(design).filter((m) => flowmap(i).includes(m))).toEqual([]);
    // The same in a proposal that leads with another tier.
    expect(flowmap(tiered({ budgetTiers: { show: true, shown: ["premium"] } }))).not.toContain("Grand 900");
    i.flowmaps = { o1: { ...i.flowmaps.o1!, design: lockBudget(design, { client: "Sam", at: "2026-12-24T00:00:00Z" }) } };
    expect(names(design).some((m) => flowmap(i).includes(m))).toBe(true);
  });

  it("holds a tier back while a device in it needs a pick", () => {
    const i = tiered({ budgetTiers: { show: true } }, undefined, false);
    const premium = proposalTiers(i)!.tiers.find((t) => t.tier.id === "premium")!;
    expect(premium.ready).toBe(false);
    expect(premium.needs).toMatchObject([{ flowmapId: "o1" }]);
    expect(premium.needs[0]!.products.length).toBeGreaterThan(0);
    expect(page(i)).toBeUndefined();
  });

  it("lists only devices that differ in the tiers it shows", () => {
    const i = tiered({ budgetTiers: { show: true, shown: ["essential", "standard"] } });
    const f = i.flowmaps.o1!;
    const other = f.design.objects.find((o) => o.productId && !f.design.tiers![o.productId]?.alternatives.premium?.productId.startsWith("pd_"))!;
    const cheap = setAlternative(f.design, other.productId!, "essential", { ...lookup(other.productId!)!, id: "pd_cheap", brand: "Acme", model: "Lite 100" });
    i.flowmaps = { o1: { ...f, design: keepStandard(cheap, "essential", ...undecided(cheap, "essential").map((n) => n.productId)) } };
    const html = page(i)!;
    expect(html).toContain("Acme Lite 100");
    expect(html.match(/<br>Conference Room/g)).toHaveLength(1);
  });

  it("shows the tiers picked for this proposal, and says what they are", () => {
    const i = tiered({ budgetTiers: { show: true } });
    i.pricing = { ...resolvePricing(undefined), tiers: [{ id: "standard", name: "Standard", description: "Reliable, for everyday rooms" }, { id: "premium", name: "Premium" }] };
    expect(page(i)).toContain("Reliable, for everyday rooms");
    i.doc = { ...i.doc, budgetTiers: { show: true, shown: ["standard"] } };
    expect(page(i)).toBeUndefined();
  });

  it("prints the link to choose under the tiers, or under the total without them", () => {
    const choiceUrl = "https://app.test/c/abc";
    const pages = (i: ProposalDocInput) => renderProposal({ ...i, choiceUrl }).pages.filter((p) => p.html.includes(choiceUrl)).map((p) => p.label);
    expect(pages(tiered())).toEqual(["Investment"]);
    expect(pages(tiered({ budgetTiers: { show: true } }))).toEqual(["Budget tiers"]);
  });

  it("takes the discount off every tier, and leaves out one with no price", () => {
    const plain = proposalTiers(tiered())!.tiers.map((t) => t.sums!.total.amount);
    const off = proposalTiers(tiered({ discount: { kind: "percent", value: 50 } }))!.tiers.map((t) => t.sums!.total.amount);
    plain.forEach((n, k) => expect(Math.abs(off[k]! - n / 2)).toBeLessThanOrEqual(1));
    const unpriced = tiered({ budgetTiers: { show: true } }, 0);
    expect(proposalTiers(unpriced)!.tiers.at(-1)).toMatchObject({ ready: false, unpriced: ["Acme Grand 900"] });
    expect(page(unpriced)).toBeUndefined();
  });
});
