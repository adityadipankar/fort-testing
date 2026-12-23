import { describe, expect, it } from "vitest";
import type { FlowmapVersionInfo } from "@signal/client";
import { versionEntries } from "../src/editor/VersionHistory";

const v = (id: string, reason: FlowmapVersionInfo["reason"], name: string | null = null) => ({ id, reason, name }) as FlowmapVersionInfo;

describe("versionEntries", () => {
  it("folds autosaves in a row, and keeps named, sent and restored-over versions on their own", () => {
    const out = versionEntries([v("1", "auto"), v("2", "auto"), v("3", "saved", "Quoted"), v("4", "auto"), v("5", "sent"), v("6", "auto", "Kept"), v("7", "auto"), v("8", "auto")]);
    expect(out.map((e) => (e.kind === "one" ? e.v.id : e.list.map((x) => x.id)))).toEqual([["1", "2"], "3", "4", "5", "6", ["7", "8"]]);
  });
});
