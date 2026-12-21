import { describe, expect, it } from "vitest";
import { DOC_FONT_FAMILY, docFontCss } from "../src/docFont";
import { renderInvoice } from "../src/invoice";

describe("team document font", () => {
  it("writes a face per file under one fixed family, falling back to Merriweather Sans", () => {
    const css = docFontCss({
      family: 'Acme "Grotesk"',
      faces: [
        { url: "/api/team/fonts/fnt_a/file", weight: 400, style: "normal", format: "woff2" },
        { url: "data:font/ttf;base64,AAAA", weight: 700, style: "italic", format: "ttf" },
      ],
    });
    expect(css.match(/@font-face/g)).toHaveLength(2);
    expect(css).toContain(`font-family: "${DOC_FONT_FAMILY}", "Report Sans"`);
    expect(css).toContain('format("truetype")');
    expect(css).not.toContain("Grotesk");
  });
  it("drops unsafe links and gives nothing without a usable face", () => {
    expect(docFontCss(null)).toBe("");
    expect(docFontCss({ family: "X", faces: [{ url: 'x"); } body { color: red', weight: 400, style: "normal", format: "woff2" }] })).toBe("");
  });
  it("reaches the invoice", () => {
    const r = renderInvoice({
      number: "INV-0001",
      status: "sent",
      issueDate: "2026-12-21",
      dueDate: "2027-01-20",
      currency: "GBP",
      lines: [{ id: "l1", description: "Display", quantity: 1, unitAmount: 10000 }],
      subtotal: 10000,
      taxes: [],
      total: 10000,
      paid: 0,
      billTo: { name: "Client", email: "", address: "", taxNumber: "" },
      company: { name: "Team" },
      font: { family: "Acme", faces: [{ url: "/f.woff2", weight: 400, style: "normal", format: "woff2" }] },
    });
    expect(r.head).toContain(DOC_FONT_FAMILY);
  });
});
