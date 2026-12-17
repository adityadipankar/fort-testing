import { describe, expect, it } from "vitest";
import { colors, palette, radius, space, textStyle, tokensCss } from "../src";

describe("design tokens", () => {
  it("resolves every semantic colour in both themes to a hex primitive", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const [name, hex] of Object.entries(colors(theme))) expect(hex, `${theme} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("matches the Figma values it was taken from", () => {
    expect(colors("light")["bg-action-primary"]).toBe(palette.primary[800]);
    expect(colors("light")["text-primary"]).toBe(palette.neutral[900]);
    expect(colors("dark")["bg-canvas"]).toBe(palette.neutral[950]);
    expect(Object.values(space)).toEqual([0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80]);
    expect(radius.md).toBe(8);
    expect(textStyle["body-sm"]).toMatchObject({ size: 14, lineHeight: 20 });
  });

  it("exposes every token as a CSS custom property", () => {
    const css = tokensCss();
    expect(css).toContain("--bg-canvas: #f0f4f3;");
    expect(css).toContain("--space-5: 16px;");
    expect(css).toContain("--radius-full: 9999px;");
    expect(css).toContain("--text-caption-size: 12px;");
    expect(css).toContain('[data-theme="dark"]');
  });
});
