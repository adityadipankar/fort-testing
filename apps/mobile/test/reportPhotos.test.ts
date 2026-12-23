import { describe, expect, it } from "vitest";
import { emptyDesign, sampleDesign, type MediaRef, type RoomDesign } from "@signal/core";
import { COVER_PX, missingPhotos, reportPhotos, THUMB_PX, Unreachable, type LoadPhoto } from "../src/lib/reportPhotos";

const photo = (id: string): MediaRef => ({ id, kind: "photo", uri: `file:///${id}.jpg`, name: "", uploaded: false });
/** A room with one object per list of photo ids. */
function room(...objects: string[][]): RoomDesign {
  const o = sampleDesign().objects[0]!;
  return { ...emptyDesign(), objects: objects.map((ids, i) => ({ ...o, id: `o${i}`, media: ids.map(photo) })) };
}
/** Ids starting "gone" can't be downloaded; "elsewhere" were never uploaded. */
const calls: [string, number[]][] = [];
const load: LoadPhoto = async (m, widths) => {
  calls.push([m.id, widths]);
  if (m.id.startsWith("gone")) throw new Error("offline");
  return m.id.startsWith("elsewhere") ? null : widths.map((w) => `${m.id}@${w}`);
};

describe("reportPhotos", () => {
  it("takes one small photo per object, and the first again for the cover", async () => {
    expect(await reportPhotos([room(["a", "b"], [], ["c"])], load)).toEqual({
      photos: { a: `a@${THUMB_PX}`, c: `c@${THUMB_PX}` },
      cover: `a@${COVER_PX}`,
      notUploaded: 0,
      failed: 0,
    });
  });
  it("uses the next photo when an object's first can't be had", async () => {
    const got = await reportPhotos([room(["gone", "b"])], load);
    expect(got).toMatchObject({ photos: { b: `b@${THUMB_PX}` }, cover: `b@${COVER_PX}`, failed: 0 });
  });
  it("counts what is missing, and still finds a cover", async () => {
    const got = await reportPhotos([room(["elsewhere"], ["gone"], ["c"], ["gone2"])], load);
    expect(got).toMatchObject({ photos: { c: `c@${THUMB_PX}` }, cover: `c@${COVER_PX}`, notUploaded: 1, failed: 2 });
  });
  it("fetches a photo shared by the sketch and the flowmap once", async () => {
    calls.length = 0;
    await reportPhotos([room(["a"]), room(["a"])], load);
    expect(calls).toHaveLength(1);
  });
  it("leaves no photo out of a big survey, but makes them smaller", async () => {
    const got = await reportPhotos([room(...Array.from({ length: 160 }, (_, i) => [`p${i}`]))], load);
    expect(Object.keys(got.photos)).toHaveLength(160);
    expect(got.photos.p159).toBe(`p159@${THUMB_PX / 2}`);
  });
  it("waits for a dead connection once, and still uses photos on this device", async () => {
    let waits = 0;
    const got = await reportPhotos([room(["r1"], ["r2"], ["here"], ["r3"])], async (m, widths, online) => {
      if (m.id === "here") return widths.map(() => "here");
      if (online) waits++;
      throw new Unreachable();
    });
    expect(waits).toBe(1);
    expect(got).toMatchObject({ photos: { here: "here" }, cover: "here", failed: 3 });
  });
  it("copes with no photos", async () => {
    expect(await reportPhotos([emptyDesign()], load)).toEqual({ photos: {}, notUploaded: 0, failed: 0 });
  });
});

describe("missingPhotos", () => {
  it("says nothing when all are there", () => expect(missingPhotos({ notUploaded: 0, failed: 0 })).toBeNull());
  it("says why, for each kind", () => {
    const m = missingPhotos({ notUploaded: 1, failed: 2 })!;
    expect(m.title).toBe("3 photos are missing from this PDF");
    expect(m.message).toContain("1 photo was taken on another device that hasn't synced it yet");
    expect(m.message).toContain("2 photos were not available");
  });
});
