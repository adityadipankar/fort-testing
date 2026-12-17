import { describe, expect, it } from "vitest";
import { checkPassword, passwordLength } from "../src/password";

describe("checkPassword (NIST SP 800-63B-4)", () => {
  it("needs at least 15 characters and counts emoji as one", () => {
    expect(checkPassword("short pass").ok).toBe(false);
    expect(checkPassword("short pass").label).toBe("Too short");
    expect(passwordLength("🎛️🎚️")).toBeLessThan(6);
    expect(checkPassword("amber rack cable 42").ok).toBe(true);
  });

  it("has no composition rules: a lowercase passphrase is fine", () => {
    const r = checkPassword("tangerine harbour lamp");
    expect(r.ok).toBe(true);
    expect(r.strength).toBeGreaterThanOrEqual(3);
  });

  it("rejects common passwords, repeats and sequences", () => {
    expect(checkPassword("passwordpassword").ok).toBe(false);
    expect(checkPassword("P@ssw0rdP@ssw0rd").ok).toBe(false);
    expect(checkPassword("correct horse battery staple").ok).toBe(false);
    expect(checkPassword("aaaaaaaaaaaaaaaa").ok).toBe(false);
    expect(checkPassword("abcabcabcabcabcabc").ok).toBe(false);
    expect(checkPassword("1234567890123456").ok).toBe(false);
    expect(checkPassword("qwertyuiopasdfgh").ok).toBe(false);
  });

  it("rejects passwords built from the account's own details or the app name", () => {
    const ctx = { email: "asha.menon@fortav.com", name: "Asha Menon", teamName: "Fort AV" };
    expect(checkPassword("ashamenon2026!!", ctx).ok).toBe(false);
    expect(checkPassword("AshaMenonFortAV1", ctx).ok).toBe(false);
    expect(checkPassword("riggstudio2026!!", ctx).ok).toBe(false);
    expect(checkPassword("Asha likes quiet amber cables", ctx).ok).toBe(true);
  });

  it("rates long, varied passwords strong", () => {
    expect(checkPassword("Blue-Velvet-Rack-Mount-9").strength).toBe(4);
    expect(checkPassword("").strength).toBe(0);
  });
});
