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
    const pages = html.match(/<section class="page"/g)!.length;
    const notes = /Notes - \d+/.test(html) ? 1 : 0;
    expect(pages).toBe(3 + survey.areas.length + 1 + notes + 1); // cover, contents, room sketch, areas, schedule, notes, sign-off
    expect(html).toContain(`data-pages="${pages}"`);
    expect(html).toContain("Contents &amp; Summary - 2"); // running header: section - page
    expect(html).toContain("Conference Room 4.02 · Sketch - 3");
    expect(html).toContain("Sketch · CR-402"); // kind line under the room name, as on proposals
    expect(html).toContain("North Wall");
    expect(html).toContain("FP-01");
    expect(html).toContain("Equipment schedule");
    expect(html).not.toContain("Bill of materials</h2>");
    expect(html).toContain("Stefan &lt;B&gt;"); // escaped
    expect(html).toContain("Existing conduit behind north wall");
  });

  it("adds flowmap, cable schedule and BOM for an option", () => {
    const survey = surveyOnly(sampleDesign());
    const html = surveyReportHtml({ ...base, survey, option: { name: "Option A · Standard", design: sampleDesign() } });
    expect(html).toContain("Flowmap · Option A · Standard");
    expect(html).toContain("Cable schedule");
    expect(html).toContain("Bill of materials");
    expect(html).toContain("Total, Option A · Standard");
    expect(html).toContain("Not priced yet");
  });

  it("puts site photos in the schedule and on the cover", () => {
    const design = sampleDesign();
    const o = design.objects[0]!;
    o.media.push({ id: "m1", kind: "photo", uri: "file:///x.jpg", name: "", uploaded: false });
    const html = surveyReportHtml({ ...base, survey: surveyOnly(design), photos: { m1: "data:image/jpeg;base64,AAAA" } });
    expect(html).toContain('url("data:image/jpeg;base64,AAAA")');
    expect(html).toContain('<div class="ph ph0"></div>'); // cover picture
    expect(html).toContain('class="thumb ph ph0"');
  });

  it("puts a larger copy on the cover when given one", () => {
    const design = sampleDesign();
    design.objects[0]!.media.push({ id: "m1", kind: "photo", uri: "file:///x.jpg", name: "", uploaded: true });
    const html = surveyReportHtml({ ...base, survey: surveyOnly(design), photos: { m1: "data:small" }, cover: "data:large" });
    expect(html).toContain('.ph0{background-image:url("data:large")}');
    expect(html).toContain('.ph1{background-image:url("data:small")}');
    expect(html).toContain('<div class="ph ph0"></div>');
    expect(html).toContain('class="thumb ph ph1"');
  });

  it("splits long tables over several pages", () => {
    const design = sampleDesign();
    const many = Array.from({ length: 40 }, (_, i) => ({ ...design.objects[0]!, id: `x${i}`, ref: `X-${i}` }));
    const html = surveyReportHtml({ ...base, survey: surveyOnly({ ...design, objects: many, connections: [] }) });
    const schedulePages = html.match(/Equipment schedule - \d+/g)!;
    expect(schedulePages.length).toBeGreaterThan(2);
  });

  it("rewrites lengths to points for iOS, leaving image data alone", () => {
    const design = sampleDesign();
    design.objects[0]!.media.push({ id: "m1", kind: "photo", uri: "f", name: "", uploaded: false });
    const html = surveyReportHtml({ ...base, survey: surveyOnly(design), units: "points", photos: { m1: "data:image/png;base64,12mm+9pt/" } });
    expect(html).toContain("12mm+9pt/");
    expect(html).toContain("width: 1052.36px");
    expect(html).toContain("@page { size: 1052.36px 744.09px");
    // Whole px just inside the sheet, or each page would spill onto a blank one.
    expect(html).toContain(".page { width: 1052px; height: 743px; }");
    expect(html).not.toMatch(/\d(mm|pt);/);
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
