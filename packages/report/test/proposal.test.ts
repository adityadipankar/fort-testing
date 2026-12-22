import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, productLookup, resolvePricing, sampleDesign, surveyOnly } from "@signal/core";
import { flowSvg, proposalHtml, type ProposalInput } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const input = (over: Partial<ProposalInput> = {}): ProposalInput => ({
  companyName: "Acme AV",
  preparedBy: "Priya <P>",
  project: { name: "Frankfurt HQ Refit", client: "Demo client", site: "Level 4" },
  rooms: [
    {
      name: "Conference Room 4.02",
      code: "CR-402",
      sketchRev: 2,
      survey: surveyOnly(sampleDesign()),
      flowmaps: [{ name: "Option A · Standard", status: "Approved", version: 3, design: sampleDesign() }],
    },
    { name: "Lobby", survey: surveyOnly(sampleDesign()), flowmaps: [] },
  ],
  lookup,
  date: "2026-12-19T08:00:00Z",
  ...over,
});
const pages = (html: string) => html.match(/<section class="page"/g)!.length;

describe("proposalHtml", () => {
  it("has cover, contents, summary, sketches, flowmap, BOM and investment pages", () => {
    const html = proposalHtml(input());
    expect(html).toContain("@page { size: 297mm 210mm");
    for (const s of ["Contents - 2", "Summary - 3", "Sketches - 4", "Flowmaps - 5", "Bills of materials - 6", "Investment &amp; acceptance"]) expect(html).toContain(s);
    expect(html).toContain("Lobby");
    expect(html).toContain("Indicative total");
    expect(html).toContain("Total, Option A · Standard");
    expect(html).toContain("Priya &lt;P&gt;"); // escaped
    expect(html).toContain("<title>Frankfurt HQ Refit - Proposal</title>");
    expect(html).toContain(`data-pages="${pages(html)}"`);
  });

  it("lays out A4 portrait", () => {
    const html = proposalHtml(input({ orientation: "portrait" }));
    expect(html).toContain("@page { size: 210mm 297mm");
    expect(html).toContain("width: 210mm; height: 297mm");
  });

  it("leaves out the parts that aren't included", () => {
    const html = proposalHtml(input({ include: { sketch: false, bom: false } }));
    expect(html).not.toContain("Sketches - ");
    expect(html).not.toContain("Bills of materials - ");
    expect(html).toContain("Flowmaps - ");
    expect(pages(html)).toBeLessThan(pages(proposalHtml(input())));
  });

  it("adds totals per currency across flowmaps", () => {
    const html = proposalHtml(input({ rooms: [input().rooms[0]!, { ...input().rooms[0]!, name: "Room 2" }] }));
    expect(html).toContain("$42,493.70");
  });
});

describe("flowSvg", () => {
  it("draws cards, ports, the rack and labelled cables", () => {
    const svg = flowSvg(sampleDesign(), lookup);
    expect(svg).toContain("NORTH WALL");
    expect(svg).toContain("FP-01");
    expect(svg).toContain("MAIN RACK");
    // Bundled cables also draw the trunks they share.
    expect(flowSvg(sampleDesign(), lookup, { bundle: false }).match(/<path d="M/g)!.length).toBe(sampleDesign().connections.length);
  });

  it("wraps a wide map into rows for a tall box", () => {
    const vb = (s: string) => s.match(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/)!.slice(1).map(Number);
    const [w1, h1] = vb(flowSvg(sampleDesign(), lookup));
    const [w2, h2] = vb(flowSvg(sampleDesign(), lookup, { aspect: 0.7 }));
    expect(w2! / h2!).toBeLessThan(w1! / h1!);
  });

  it("says when a flowmap is empty", () => {
    expect(flowSvg(surveyOnly({ ...sampleDesign(), objects: [], racks: [], connections: [] }), lookup)).toContain("No devices on this flowmap yet");
  });

  it("shows prices in the project's currency with its taxes", () => {
    const pricing = resolvePricing({ currency: "EUR", exchangeRates: { USD: 0.92 }, taxRates: [{ id: "vat", name: "VAT", percent: 19, default: true }] });
    const html = proposalHtml(input({ pricing }));
    expect(html).toContain("Subtotal");
    expect(html).toContain("VAT 19%");
    expect(html).toContain("€");
    expect(html).not.toContain("Mixed currencies");
    expect(html).toContain("converted to EUR");
    expect(html).not.toContain(", and taxes unless listed");
  });
});
