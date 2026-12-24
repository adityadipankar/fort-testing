import { describe, expect, it } from "vitest";
import { LENGTH_UNITS, defaultLengthUnit, formatLength, formatRunLength, parseLength, typedUnit } from "../src";

describe("lengths in a chosen unit", () => {
  it("formats millimetres in each unit", () => {
    expect(formatLength(3200, "mm")).toBe("3200 mm");
    expect(formatLength(3205, "cm")).toBe("320.5 cm");
    expect(formatLength(3200, "m")).toBe("3.20 m");
    expect(formatLength(3200.4, "ft-in")).toBe(`10'-6"`);
    expect(formatLength(3213, "ft-in")).toBe(`10'-6 1/2"`);
    expect(formatLength(3200.4, "in")).toBe(`126"`);
    expect(formatLength(305, "ft-in")).toBe(`1'-0"`);
  });
  it("reads a typed length with or without its unit", () => {
    expect(parseLength("3200", "mm")).toBe(3200);
    expect(parseLength("3.2", "m")).toBe(3200);
    expect(parseLength("3.2m", "mm")).toBe(3200);
    expect(parseLength("320 cm", "ft-in")).toBe(3200);
    expect(parseLength(`10'6"`, "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength(`10' 6 1/2"`, "mm")).toBeCloseTo(3213.1, 1);
    expect(parseLength("10ft 6in", "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength("126in", "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength("10", "ft-in")).toBeCloseTo(3048, 1);
    expect(parseLength("3,2", "m")).toBe(3200);
    expect(parseLength("abc", "mm")).toBeNull();
    expect(parseLength("", "mm")).toBeNull();
  });
  it("defaults to feet and inches in the US, millimetres elsewhere", () => {
    expect(defaultLengthUnit("en-US")).toBe("ft-in");
    expect(defaultLengthUnit("en-GB")).toBe("mm");
    expect(defaultLengthUnit("de")).toBe("mm");
  });
});

describe("points and decimal feet", () => {
  it("formats them", () => {
    expect(formatLength(3810, "ft")).toBe("12.5 ft");
    expect(formatLength(304.8, "ft", { suffix: false })).toBe("1");
    expect(formatLength(25.4, "pt")).toBe("72 pt");
    expect(formatLength(12.7 / 2, "pt")).toBe("18 pt");
  });

  it("reads them, a bare number in the sketch's unit", () => {
    expect(parseLength("12.5 ft", "mm")).toBeCloseTo(3810);
    expect(parseLength("12.5'", "mm")).toBeCloseTo(3810);
    expect(parseLength("12.5", "ft")).toBeCloseTo(3810);
    expect(parseLength("72pt", "mm")).toBeCloseTo(25.4);
    expect(parseLength("36 pt", "m")).toBeCloseTo(12.7);
    expect(parseLength("72", "pt")).toBeCloseTo(25.4);
    expect(parseLength("2 m", "pt")).toBe(2000);
  });

  it("lists both in the unit picker", () => {
    expect(LENGTH_UNITS.map((u) => u.id)).toEqual(["mm", "cm", "m", "ft-in", "ft", "in", "pt"]);
  });
});

describe("feet and inches typed without marks", () => {
  it("reads feet then inches", () => {
    expect(parseLength("10 6", "ft-in")).toBeCloseTo(3200.4, 1);
    expect(parseLength("10-6 1/2", "ft-in")).toBeCloseTo(3213.1, 1);
    expect(parseLength("0 9", "ft-in")).toBeCloseTo(228.6, 1);
    expect(parseLength("10 1/2", "ft-in")).toBeCloseTo(3200.4, 1); // ten and a half feet, as before
    expect(parseLength("10 14", "ft-in")).toBeNull();
    expect(parseLength("10 6", "m")).toBeNull();
  });
  it("shows a cable run in feet or metres", () => {
    expect(formatRunLength(15, "ft-in")).toBe("49.2 ft");
    expect(formatRunLength(15, "mm")).toBe("15 m");
  });
});

describe("the unit typed with a length", () => {
  it("tells which it is, and leaves a bare number to the menu", () => {
    const units = { "12": null, "10 6": null, "12 ft": "ft", "12'": "ft-in", "10'-6\"": "ft-in", "10ft 6in": "ft-in", '126"': "in", "126 inches": "in", "3.2m": "m", "3,2 meters": "m", "320 cm": "cm", "3200 mm": "mm" };
    for (const [text, unit] of Object.entries(units)) expect([text, typedUnit(text)]).toEqual([text, unit]);
  });
  it("reads units written out", () => {
    expect(parseLength("3.5 meters", "mm")).toBe(3500);
    expect(parseLength("3.5metres", "ft")).toBe(3500);
    expect(parseLength("20 centimeters", "m")).toBe(200);
    expect(parseLength("12 feet", "mm")).toBeCloseTo(3657.6);
  });
});
