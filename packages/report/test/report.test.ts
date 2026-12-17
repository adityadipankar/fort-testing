import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, productLookup, sampleDesign, surveyOnly } from "@signal/core";
import { sketchSvg, surveyReportHtml } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const base = {
  project: { name: "Frankfurt HQ Refit", client: "Demo client", site: "North Building · Level 4" },
  room: { name: "Conference Room 4.02", code: "CR-402", surveyedBy: "Stefan <B>", assignedTo: "Viktor", date: "2026-08-02T12:37:00Z" },
  lookup,
};

describe("surveyReportHtml", () => {
  it("renders a survey-only report", () => {
    const survey = surveyOnly(sampleDesign());
    const html = surveyReportHtml({ ...base, survey });
    const pages = html.match(/<section class="page">/g)!.length;
    expect(pages).toBe(2 + survey.areas.length + 1); // cover, overview, areas, notes
    expect(html).toContain("PAGE 1 OF " + pages);
    expect(html).toContain("North Wall");
    expect(html).toContain("FP-01");
    expect(html).not.toContain("Bill of materials</h2>");
    expect(html).toContain("Stefan &lt;B&gt;"); // escaped
    expect(html).toContain("Existing conduit behind north wall");
  });

  it("adds signal flow and BOM for an option", () => {
    const survey = surveyOnly(sampleDesign());
    const html = surveyReportHtml({ ...base, survey, option: { name: "Option A · Standard", design: sampleDesign() } });
    expect(html).toContain("Signal flow");
    expect(html).toContain("Bill of materials");
    expect(html).toContain("Grand total");
    expect(html).toContain("FB-01 · OUT 2");
    expect(html).toContain("Not priced yet");
  });
});

describe("sketchSvg", () => {
  it("draws shapes and markers", () => {
    const svg = sketchSvg(sampleDesign());
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("<path");
    expect(svg).toContain(">FP<");
  });
  it("draws an empty svg for an empty design", () => {
    expect(sketchSvg({ ...sampleDesign(), sketch: { shapes: [], fixtures: [], annotations: [] }, objects: [] })).toContain("</svg>");
  });
});
