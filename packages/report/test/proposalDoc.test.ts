import { describe, expect, it } from "vitest";
import { ProposalDoc, SAMPLE_PRODUCTS, defaultProposalDoc, productLookup, sampleDesign, surveyOnly, type RichNode } from "@signal/core";
import { bookletOrder, paginateRich, renderProposal, richHtml, type ProposalDocInput } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}${++n}`;
const base = defaultProposalDoc(
  { rooms: [{ id: "r1", hasSketch: true, flowmaps: [{ id: "o1", approved: true, updatedAt: "2026-12-19" }] }] },
  newId,
);
const para = (text: string): RichNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const input = (doc: Partial<ProposalDoc> = {}): ProposalDocInput => ({
  doc: ProposalDoc.parse({ ...base, ...doc }),
  companyName: "Acme AV",
  preparedBy: "Priya",
  project: { name: "Frankfurt HQ Refit", client: "Demo client", site: "Level 4" },
  rooms: { r1: { name: "Conference Room", code: "CR-402", survey: surveyOnly(sampleDesign()) } },
  flowmaps: { o1: { name: "Option A", roomId: "r1", status: "Approved", version: 3, design: sampleDesign() } },
  lookup,
  date: "2026-12-19T08:00:00Z",
});

describe("renderProposal", () => {
  it("draws the default proposal with numbered contents", () => {
    const r = renderProposal(input());
    expect([...new Set(r.pages.map((p) => p.kind))]).toEqual(["cover", "contents", "summary", "sketch", "flowmap", "bom", "investment", "acceptance"]);
    expect(r.html).toContain("@page { size: 297mm 210mm");
    const contents = r.pages[1]!.html;
    expect(contents).toContain("<span>Summary</span><span>03</span>");
    expect(contents).toContain(`<span>Acceptance</span><span>${String(r.pages.length).padStart(2, "0")}</span>`);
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
