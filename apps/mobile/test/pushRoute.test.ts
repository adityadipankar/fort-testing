import { describe, expect, it } from "vitest";
import { routeFor } from "../src/lib/pushRoute";

describe("tapped push notifications", () => {
  it("open the flowmap, else the project, else Surveys", () => {
    expect(routeFor({ optionId: "opt 1", projectId: "p1" })).toBe("/option/opt%201");
    expect(routeFor({ projectId: "p1" })).toBe("/project/p1");
    expect(routeFor({ reason: "seat_request" })).toBe("/");
    expect(routeFor(null)).toBe("/");
  });
});
