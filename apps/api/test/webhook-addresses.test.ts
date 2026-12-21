import { describe, expect, it } from "vitest";
import { isPrivate, webhookUrlProblem } from "../src/webhooks";

describe("webhook address check", () => {
  it("lets public IPv4 and IPv6 addresses through", () => {
    for (const ip of ["8.8.8.8", "46.4.105.116", "13.229.107.95", "2a01:4f8:1c1c::1", "::ffff:8.8.8.8"]) expect(isPrivate(ip), ip).toBe(false);
  });
  it("blocks private, loopback and link-local addresses, also when IPv4-mapped", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "192.168.1.1", "172.16.0.5", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"])
      expect(isPrivate(ip), ip).toBe(true);
  });
  it("accepts a public https URL and refuses a private one", () => {
    expect(webhookUrlProblem("https://8.8.8.8/hook", false)).toBeNull();
    expect(webhookUrlProblem("https://example.com/hook", false)).toBeNull();
    expect(webhookUrlProblem("https://127.0.0.1/hook", false)).not.toBeNull();
    expect(webhookUrlProblem("https://[::ffff:127.0.0.1]/hook", false)).not.toBeNull();
  });
});
