import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "../src/svgSanitize";

describe("SVG logo cleaning", () => {
  it("keeps the drawing and its styles", () => {
    const out = sanitizeSvg(
      `<?xml version="1.0"?><!-- Illustrator --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>.a{fill:#0a7f58}</style><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path class="a" d="M0 0h10v10z" fill="url(#g)"/></svg>`,
    )!;
    expect(out).toContain('viewBox="0 0 10 10"');
    expect(out).toContain(".a{fill:#0a7f58}");
    expect(out).toContain('fill="url(#g)"');
    expect(out).not.toContain("Illustrator");
  });
  it("removes scripts, handlers, links, foreign content and outside references", () => {
    const out = sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)"><rect width="1" height="1"/></a><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject><image href="https://evil.example/x.png"/><use xlink:href="https://evil.example/s.svg#a"/><rect width="2" height="2" style="fill:url(https://evil.example/p)" onclick="x()"/><style>@import url(https://evil.example/a.css);</style><animate attributeName="href" to="javascript:alert(1)"/><circle r="1"/></svg>`,
    )!;
    for (const bad of ["script", "onload", "onclick", "javascript", "foreignObject", "evil.example", "@import", "animate", "<a "]) expect(out).not.toContain(bad);
    expect(out).toContain("<circle");
  });
  it("refuses DOCTYPEs, entities, non-SVG and empty drawings", () => {
    expect(sanitizeSvg(`<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>`)).toBeNull();
    expect(sanitizeSvg(`<html><body/></html>`)).toBeNull();
    expect(sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>`)).toBeNull();
    expect(sanitizeSvg(`not xml <`)).toBeNull();
  });
});
