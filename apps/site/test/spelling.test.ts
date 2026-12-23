import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderPages } from "../build";
import { searchable } from "../src/spelling";

/**
 * The site is in American English. This reads what people and search engines see: text, titles, descriptions,
 * alternative text, structured data and llms.txt. Not addresses, #anchors, ids or code.
 */

/** British words a page may show because it quotes the app, exactly as the app writes them. Remove each when the app changes. */
const APP_LABELS: readonly { file: string; label: string }[] = [
  // Our copy of a real proposal, whose legend the app writes.
  { file: "public/bento-proposal.html", label: "Lines are cable runs, labelled with the cable and its length" },
];

const BRITISH = new RegExp(
  `\\b(?:${[
    // -our
    "\\w*(?:lab|col|fav|neighb|behavi|harb|hon|hum|rum|flav|vap|endeav|arm|parl|rig|vig|od|sav|val|clam|splend|tum)our(?!ce|is)\\w*",
    // -re
    "\\w*(?:met|cent|lit|fib|theat|calib|spect|lust|somb|meag|manoeuv)(?:re|res|red|ring)",
    // -ise, -yse: not the words Americans also write with an s
    "(?!(?:adv|rev|dev|superv|telev|improv|surpr|comprom|exerc|franch|merchand|adverti|prom|prem|prec|conc|expert|enterpr|disgu|demi|desp|ra|cru|bru|pra|no|po|ar|r|w)is(?:e|ed|es|ing|er|ers)\\b)\\w{2,}(?:[bcdfglmnrtv])is(?:e|ed|es|ing|ation|ations|ational|er|ers)",
    "\\w+ys(?:e|ed|es|ing)(?<!keys\\w*)",
    // Doubled l, and single l where Americans double it
    "(?:cancel|label|total|travel|model|signal|channel|level|dial|panel|fuel|marshal|counsel|equal|initial|pencil|tunnel|unravel)l(?:ed|ing|er|ers)",
    "(?:fulfil|enrol|instal|distil|skilful|wilful)(?:s|ment|ments)?",
    // -ogue, -ence, -ement
    "(?:catalog|dialog|analog)ue\\w*",
    "(?:licen|defen|offen|preten)ce[sd]?",
    "practis\\w+",
    "(?:judge|acknowledge)ment\\w*",
    // Single words
    "grey\\w*|cheques?|tyres?|kerbs?|programmes?|storeys?|aluminium|mould\\w*|plough\\w*|draught\\w*|sceptic\\w*|jewellery|ageing|cosy|artefacts?|whilst|amongst|learnt|spelt|burnt|maths|car parks?|postcodes?|enquir\\w+|bins?|rubbish|fortnight\\w*",
  ].join("|")})\\b`,
  "gi",
);
/** -ise words that are the same in both, and names. */
const SAME = /^(?:advertis|advis|revis|devis|supervis|televis|improvis|surpris|compromis|exercis|franchis|merchandis|promis|premis|precis|concis|expertis|enterpris|disguis|demis|despis|exercis|prais|rais|cruis|bruis|nois|otherwis|likewis)/i;

export const british = (text: string) => [...text.matchAll(BRITISH)].map((m) => m[0]).filter((w) => !SAME.test(w));

const unescape = (s: string) => s.replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
/** Everything a page shows or says about itself. */
function visible(html: string): string {
  const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ");
  const said = [...body.matchAll(/\s(?:alt|title|aria-label|placeholder|content|data-help-item)="([^"]*)"/g)].map((m) => m[1]);
  return unescape([body.replace(/<[^>]+>/g, " "), ...said, ...data].join(" ")).replace(/(?:https?:\/\/|\/)[\w./#?=-]+/g, " ").replace(/\s+/g, " ");
}

describe("American spelling", () => {
  const dir = mkdtempSync(join(tmpdir(), "rigg-spelling-"));
  renderPages(dir, { base: "", appUrl: "https://app.rigg.design", origin: "https://rigg.design", indexable: true });
  const check = (file: string, text: string) => {
    for (const x of APP_LABELS) if (x.file === file) text = text.replaceAll(x.label, " ");
    return british(text).map((w) => `${file}: ${w}`);
  };

  it("is used on every page, in the help center and in llms.txt", () => {
    const files = readdirSync(dir).filter((f) => /\.(html|txt)$/.test(f));
    expect(files.length).toBeGreaterThan(80);
    expect(files.flatMap((f) => check(f, visible(readFileSync(join(dir, f), "utf8"))))).toEqual([]);
  });

  it("is used in the visuals drawn as pages, except where they quote the app", () => {
    const pub = join(__dirname, "../public");
    expect(readdirSync(pub).filter((f) => f.endsWith(".html")).flatMap((f) => check(`public/${f}`, visible(readFileSync(join(pub, f), "utf8"))))).toEqual([]);
  });

  it("is used in the words scripts write on the page", () => {
    const src = join(__dirname, "../src");
    const files = [...readdirSync(src).filter((f) => f.endsWith("-client.ts")), ...readdirSync(join(src, "tools")).filter((f) => f.endsWith(".ts")).map((f) => `tools/${f}`)];
    // Text has a space or a capital; a lone lowercase word in quotes is a value in the code.
    const strings = (code: string) => [...code.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").matchAll(/"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2]!).filter((s) => /[A-Z ]/.test(s));
    expect(files.flatMap((f) => check(f, strings(readFileSync(join(src, f), "utf8")).join(" ")))).toEqual([]);
  });

  it("notices British words, and leaves American ones alone", () => {
    expect(british("Labour, colours, 3 metres, the help centre, organise, analysed, labelled, totalled, licence, catalogue, grey, car park")).toHaveLength(12);
    expect(british("Your four tours, an hour, parameters, raise, precise, advertising, otherwise, exercise, controlled, installed, installer, filled, difference, license, analysis, keys, resource, enterprise, our premises, basis, dialog")).toEqual([]);
  });

  it("finds guides in help search by either spelling", () => {
    const text = searchable("add costs and labor in the help center, in meters, and organize it");
    for (const w of ["labor", "labour", "labou", "centre", "center", "metres", "organise", "organize"]) expect(text, w).toContain(w);
  });
});
