import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import job from "./sample-job.json";

const PUBLIC = new URL("../public/", import.meta.url);
const SRC = new URL("../src/", import.meta.url);
const cents = (s: string) => Math.round(Number(s.replace(/[$,]/g, "")) * 100);
const money = (n: number) => (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const sum = (lines: { total: string }[]) => money(lines.reduce((n, l) => n + cents(l.total), 0));
const AMOUNT = /\$[\d,]+\.\d{2}/g;

/** The words a visual shows, without its styles, scripts and notes. */
const words = (file: string) =>
  readFileSync(new URL(file, PUBLIC), "utf8")
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
const visuals = readdirSync(PUBLIC).filter((f) => f.endsWith(".html")).map((file) => ({ file, text: words(file) }));
const priced = visuals.filter((v) => v.text.match(AMOUNT));

/** Every amount the job can show: a line, one of its units, an area, a total, and the same after the swap. */
const known = new Set<string>();
for (const r of job.rooms) {
  known.add(r.total);
  if (r.cost) for (const a of [r.cost, r.margin]) known.add(a);
  for (const l of r.lines) {
    known.add(l.total);
    if ("cost" in l) known.add(l.cost);
    known.add(money(cents(l.total) / l.qty));
    known.add(sum(r.lines.filter((x) => x.area === l.area)));
  }
  if (r.swap && r.other) {
    const area = r.lines.find((l) => l.item === r.swap.out)!.area;
    const after = r.lines.map((l) => (l.item === r.swap.out ? { ...l, total: r.swap.price } : l));
    for (const a of [r.swap.price, r.swap.total, r.other.total, sum(after.filter((l) => l.area === area))]) known.add(a);
  }
}

describe("the sample job", () => {
  it("adds up", () => {
    for (const r of job.rooms) {
      expect(sum(r.lines), r.room).toBe(r.total);
      if (r.cost) {
        const cost = r.lines.reduce((n, l) => n + ("cost" in l ? cents(l.cost) * l.qty : 0), 0);
        expect(money(cost)).toBe(r.cost);
        expect(money(cents(r.total) - Math.round(cost))).toBe(r.margin);
      }
      if (r.swap) expect(sum(r.lines.map((l) => (l.item === r.swap.out ? { total: r.swap.price } : l)))).toBe(r.swap.total);
    }
  });

  it("is the only source of amounts in the visuals", () => {
    expect(priced.length).toBeGreaterThan(5);
    for (const { file, text } of priced) expect(text.match(AMOUNT)!.filter((a) => !known.has(a)), file).toEqual([]);
  });

  it("gives each product the same price wherever it's listed", () => {
    for (const { file, text } of priced)
      for (const { item, total } of job.rooms.flatMap((r) => r.lines)) {
        const model = item.slice(item.indexOf(" ") + 1);
        for (let i = text.indexOf(` ${model} `); i >= 0; i = text.indexOf(` ${model} `, i + 1)) {
          // A drawing names products without prices: only a price in the same row counts.
          // Nor does a flowmap card beside a BOM: an area's heading starts the BOM's own rows.
          // Nor does the total under a drawing ("9 cables in this room $430.25"): it is the whole area's.
          const near = text.slice(i, i + 110).replace(/\d+ cables in this room .*/, "").replace(/NORTH WALL .*/, "").match(AMOUNT)?.slice(0, 2);
          if (near) expect(near, `${model} in ${file}`).toContain(total);
        }
      }
  });

  it("gives an option one total, and shows the swap as a change from it", () => {
    const main = job.rooms[0]!;
    for (const { file, text } of priced) {
      const first = text.match(/Option A · Standard (?:\d+ )?(\$[\d,]+\.\d{2})/)?.[1];
      if (first) expect(first, file).toBe(main.total);
      if (text.includes(main.swap!.total)) expect(text, file).toContain(main.total);
    }
  });

  it("is what the descriptions quote", () => {
    for (const f of readdirSync(SRC).filter((f) => /^(scenes|sheets|help-shots|help-content)\./.test(f)))
      expect((readFileSync(new URL(f, SRC), "utf8").match(AMOUNT) ?? []).filter((a) => !known.has(a)), f).toEqual([]);
  });
});
