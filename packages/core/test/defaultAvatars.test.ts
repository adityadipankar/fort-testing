import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_AVATARS, defaultAvatarKey, defaultAvatarOf } from "../src";

describe("default profile pictures", () => {
  it("each have their file in the web app and in Rigg Survey", () => {
    const at = (dir: string) => DEFAULT_AVATARS.filter((id) => !existsSync(new URL(`../../../apps/${dir}/${id}.webp`, import.meta.url)));
    expect(at("web/public/default-avatars")).toEqual([]);
    expect(at("mobile/assets/avatars")).toEqual([]);
  });

  it("are told apart from uploads, no picture, and ones this version doesn't have", () => {
    expect(defaultAvatarOf(defaultAvatarKey("sage-teal-1"))).toBe("sage-teal-1");
    expect(defaultAvatarOf("0f3a9c21-77b")).toBeNull();
    expect(defaultAvatarOf(null)).toBeNull();
    expect(defaultAvatarOf("preset:not-made-yet")).toBeNull();
  });
});
