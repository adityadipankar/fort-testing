import {
  CATEGORY_LABEL,
  PRICE_LIST_FIELDS,
  PRICE_LIST_FIELD_LABEL,
  ProductCategory,
  SIZE_LABEL,
  brandLogoCoverage,
  findHeaderRow,
  formatMoney,
  guessMapping,
  planPriceListImport,
  readPriceList,
  type PriceListField,
  type PriceListMapping,
  type PriceListPlanItem,
  type Product,
  type SizeField,
} from "@signal/core";
import { readTableFile, type ReadTable } from "@signal/report";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { api, ApiError, newId } from "../api";
import { useLengthUnit } from "../survey/unit";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

type Step = "file" | "columns" | "review";
type Show = "changed" | "new" | "same" | "skipped";

const pct = (d: number) => `${d > 0 ? "+" : ""}${(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`;
const title = (p: Product) => (p.brand || p.model ? `${p.brand} ${p.model}`.trim() : p.name);
const money = (p: Product) => (p.unitPrice.amount ? formatMoney(p.unitPrice) : "–");

/** At least one way to find the item, and at least one thing to update. */
function mappingProblem(m: PriceListMapping): string | null {
  if (m.model === undefined && m.sku === undefined) return "Pick the column with the model or the SKU, so items can be matched.";
  if (m.price === undefined && m.cost === undefined && m.labourHours === undefined && m.width === undefined && m.depth === undefined && m.height === undefined) return "Pick the column with the price, the cost or a size.";
  return null;
}

/**
 * Import a supplier's price list into the team library: choose a CSV or
 * Excel file, say which column is which (guessed from the header), then see
 * exactly what changes before anything is saved. Matching is by brand and
 * model, then SKU; see core priceList.ts.
 */
export function PriceListImport({ library, onClose, onDone }: { library: Product[]; onClose: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("file");
  const [fileName, setFileName] = useState("");
  const [tables, setTables] = useState<ReadTable[]>([]);
  const [sheet, setSheet] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<PriceListMapping>({});
  const [source, setSource] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [category, setCategory] = useState<ProductCategory>("accessory");
  const [addNew, setAddNew] = useState(true);
  const [show, setShow] = useState<Show>("changed");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [markup, setMarkup] = useState<number | undefined>(undefined);

  useEffect(() => {
    api.team().then(
      (t) => {
        if (t.settings.currency) setCurrency(t.settings.currency);
        // The team's markup on cost (cost/margin settings); missing on servers without it.
        const m = (t.settings as { markupPercent?: number }).markupPercent;
        if (typeof m === "number") setMarkup(m);
      },
      () => {},
    );
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const rows = tables[sheet]?.rows ?? [];
  const pickSheet = (i: number, ts = tables) => {
    const r = ts[i]?.rows ?? [];
    const h = findHeaderRow(r);
    setSheet(i);
    setHeaderRow(h);
    setMapping(guessMapping(r[h] ?? []));
  };

  const open = async (file: File) => {
    setError("");
    try {
      const ts = (await readTableFile(file.name, new Uint8Array(await file.arrayBuffer()))).filter((t) => t.rows.some((r) => r.some(Boolean)));
      if (!ts.length) throw new Error("The file has no rows");
      setTables(ts);
      setFileName(file.name);
      // The sheet with the most rows is usually the price list (not the cover or the terms).
      const biggest = ts.reduce((best, t, i) => (t.rows.length > ts[best]!.rows.length ? i : best), 0);
      pickSheet(biggest, ts);
      // A title above the header is usually the supplier's name; else the file name.
      const top = ts[biggest]!.rows;
      const title = findHeaderRow(top) > 0 ? (top[0] ?? []).find((c) => c.trim()) : undefined;
      setSource((s) => s || (title && title.length <= 60 ? title : file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim()));
      setStep("columns");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file");
    }
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void open(f);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) void open(f);
  };

  const header = rows[headerRow] ?? [];
  const width = Math.min(60, Math.max(header.length, ...rows.slice(headerRow + 1, headerRow + 6).map((r) => r.length)));
  const fieldOf = (col: number) => PRICE_LIST_FIELDS.find((f) => mapping[f] === col) ?? "";
  const setColumn = (col: number, field: PriceListField | "") =>
    setMapping((m) => {
      const next: PriceListMapping = {};
      for (const f of PRICE_LIST_FIELDS) if (m[f] !== undefined && m[f] !== col && f !== field) next[f] = m[f];
      if (field) next[field] = col;
      return next;
    });
  const problem = mappingProblem(mapping);
  const unit = useLengthUnit();

  const read = useMemo(
    () => (step === "review" ? readPriceList(rows, headerRow, mapping, { currency, category, unit }) : null),
    [step, rows, headerRow, mapping, currency, category, unit],
  );
  const plan = useMemo(
    () =>
      read
        ? planPriceListImport(library, read.entries, { source: source.trim() || fileName, at: new Date().toISOString(), addNew: true, newId, defaults: { currency, category, unit }, markupPercent: markup })
        : null,
    [read, library, source, fileName, currency, category, unit, markup],
  );
  const skipped = useMemo(() => [...(read?.skipped ?? []), ...(plan?.skipped ?? [])].sort((a, b) => a.row - b.row), [read, plan]);
  const toSave = plan ? plan.items.filter((i) => i.kind !== "new" || addNew) : [];
  // Which brands in the file show their logo (core brands.ts); the rest get a letter tile.
  const logos = useMemo(() => brandLogoCoverage(plan?.items.map((i) => i.item) ?? []), [plan]);
  const counts = { changed: plan?.counts.changed ?? 0, new: plan?.counts.new ?? 0, same: plan?.counts.same ?? 0, skipped: skipped.length };
  const firstShow: Show = counts.changed ? "changed" : counts.new ? "new" : counts.same ? "same" : "skipped";

  const review = () => {
    setShow("changed");
    setStep("review");
  };
  useEffect(() => {
    if (step === "review" && counts[show] === 0 && counts[firstShow] > 0) setShow(firstShow);
  }, [step, show, firstShow]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = async () => {
    if (!toSave.length) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.importLibrary({ source: source.trim() || fileName, fileName, items: toSave.map((i) => i.item) });
      toast(`Catalog updated: ${r.added} added, ${r.updated} updated`);
      onDone();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 402
          ? e.message
          : e instanceof ApiError && e.status === 403
            ? "You need an editor seat to change the team catalog."
            : "Couldn't save the import. Check the connection and try again.",
      );
      setBusy(false);
    }
  };

  const listed: PriceListPlanItem[] = plan ? plan.items.filter((i) => i.kind === show) : [];
  const LIST_MAX = 300;

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={() => !busy && onClose()}>
      <div className="modal pl-modal" role="dialog" aria-modal="true" aria-labelledby="pl-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="pl-title" className="text-h4 ellipsis">
              Import price list
            </h2>
            <span className="muted text-caption">
              {step === "file" && "Fills or refreshes your team catalog. Only your team sees it."}
              {step === "columns" && `${fileName} · say which column is which`}
              {step === "review" && `${fileName} · nothing is saved until you update the catalog`}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <ol className="pl-steps text-caption" aria-label="Steps">
          {(["file", "columns", "review"] as Step[]).map((s, i) => (
            <li key={s} className={s === step ? "on" : ""} aria-current={s === step ? "step" : undefined}>
              <span className="pl-step-n">{i + 1}</span>
              {s === "file" ? "File" : s === "columns" ? "Columns" : "Review"}
            </li>
          ))}
        </ol>

        {step === "file" && (
          <div
            className={`pl-drop ${dragging ? "on" : ""}`}
            onDragOver={(e) => (e.preventDefault(), setDragging(true))}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <span className="tile lg sketch">
              <Icon name="upload" />
            </span>
            <strong>Drop a CSV or Excel file here</strong>
            <p className="muted text-caption">
              Any supplier's layout works: you say which column holds the brand, model, price and so on. Items already in your catalog are matched by brand and model (or SKU) and get the new price; the rest can be added.
            </p>
            <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
              Choose file
            </button>
            <input ref={fileInput} type="file" hidden accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onFile} />
          </div>
        )}

        {step === "columns" && (
          <>
            <div className="pl-settings">
              <label className="pl-field">
                <span className="pl-label">Supplier</span>
                <input className="input" value={source} maxLength={120} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Midwich, ADI, Jaycar" />
              </label>
              {tables.length > 1 && (
                <label className="pl-field">
                  <span className="pl-label">Sheet</span>
                  <Select value={sheet} onChange={(e) => pickSheet(Number(e.target.value))} aria-label="Sheet">
                    {tables.map((t, i) => (
                      <option key={i} value={i}>
                        {t.name} ({t.rows.length} rows)
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label className="pl-field">
                <span className="pl-label">Header row</span>
                <Select
                  value={headerRow}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    setHeaderRow(h);
                    setMapping(guessMapping(rows[h] ?? []));
                  }}
                  aria-label="Header row"
                >
                  {rows.slice(0, 30).map((r, i) => (
                    <option key={i} value={i}>
                      Row {i + 1}
                      {r.some(Boolean) ? `: ${r.filter(Boolean).slice(0, 3).join(", ").slice(0, 50)}` : " (empty)"}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="pl-field">
                <span className="pl-label">Currency</span>
                <CurrencySelect value={currency} onChange={setCurrency} label="Currency when the file doesn't say" />
              </label>
              <label className="pl-field">
                <span className="pl-label">New items are</span>
                <Select value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)} aria-label="Category for new items">
                  {ProductCategory.options.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            <p className="faint text-caption">
              The currency is used when a row doesn't give its own, and the category when neither the row nor the item's name says what it is.
              {mapping.price === undefined && mapping.cost !== undefined && markup !== undefined && ` With no sell price column, new items are priced at cost plus your team's ${markup}% markup.`}
            </p>
            <div className="pl-columns admin-table-wrap">
              <table className="admin-table pl-map">
                <thead>
                  <tr>
                    <th>Column in the file</th>
                    <th>Example</th>
                    <th>Fills</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: width }, (_, c) => {
                    const samples = rows
                      .slice(headerRow + 1)
                      .map((r) => r[c] ?? "")
                      .filter((v, i, all) => v && all.indexOf(v) === i)
                      .slice(0, 2);
                    return (
                      <tr key={c} className={fieldOf(c) ? "" : "pl-unused"}>
                        <td className="ellipsis">{header[c] || <span className="faint">Column {c + 1}</span>}</td>
                        <td className="muted ellipsis">{samples.join(" · ") || "–"}</td>
                        <td className="pl-fill">
                          <Select value={fieldOf(c)} onChange={(e) => setColumn(c, e.target.value as PriceListField | "")} aria-label={`What ${header[c] || `column ${c + 1}`} fills`}>
                            <option value="">Don't import</option>
                            {PRICE_LIST_FIELDS.map((f) => (
                              <option key={f} value={f}>
                                {PRICE_LIST_FIELD_LABEL[f]}
                              </option>
                            ))}
                          </Select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {step === "review" && plan && (
          <>
            <div className="seg pl-tabs" role="tablist">
              {(
                [
                  ["changed", "Changes"],
                  ["new", "New"],
                  ["same", "Unchanged"],
                  ["skipped", "Skipped"],
                ] as [Show, string][]
              ).map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={show === k} className={show === k ? "on" : ""} disabled={!counts[k]} onClick={() => setShow(k)}>
                  {label}
                  <span className="faint">{counts[k]}</span>
                </button>
              ))}
            </div>
            <div className="pl-list admin-table-wrap">
              {show === "skipped" ? (
                <table className="admin-table compact">
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Why it's left out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {skipped.slice(0, LIST_MAX).map((s) => (
                      <tr key={`${s.row}:${s.reason}`}>
                        <td className="num pl-row-n">{s.row}</td>
                        <td>{s.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="admin-table compact">
                  <thead>
                    <tr>
                      <th>Item</th>
                      {show === "new" && <th>Category</th>}
                      {show === "changed" && <th>Was</th>}
                      <th className="num">{show === "changed" ? "Now" : "Price"}</th>
                      {show === "changed" && <th className="num">Change</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.slice(0, LIST_MAX).map((i) => {
                      const price = i.changes.find((c) => c.field === "price");
                      const others = i.changes.filter((c) => c.field !== "price");
                      return (
                        <tr key={`${i.row}:${i.item.id}`}>
                          <td>
                            <div className="lib-item">
                              <Logo brand={i.item.brand} name={i.item.name} size="sm" />
                              <div>
                                <div className="ellipsis">{title(i.item)}</div>
                                {show === "new" && i.item.name !== title(i.item) && <div className="faint text-caption ellipsis">{i.item.name}</div>}
                                {others.length > 0 && (
                                  <div className="faint text-caption ellipsis">
                                    {others.map((c) => `${c.field === "labourHours" ? "Labor" : c.field === "priceUnit" ? "Unit" : c.field === "sku" ? "SKU" : c.field in SIZE_LABEL ? SIZE_LABEL[c.field as SizeField] : c.field[0]!.toUpperCase() + c.field.slice(1)} ${c.from === "none" ? "" : `${c.from} → `}${c.to}`).join(" · ")}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          {show === "new" && <td className="muted">{CATEGORY_LABEL[i.item.category]}</td>}
                          {show === "changed" && <td className="muted">{price ? price.from : "same price"}</td>}
                          <td className="num">{money(i.item)}</td>
                          {show === "changed" && (
                            <td className={`num ${i.priceDelta && i.priceDelta > 0 ? "pl-up" : i.priceDelta && i.priceDelta < 0 ? "pl-down" : "faint"}`}>
                              {i.priceDelta !== null && price ? pct(i.priceDelta) : "–"}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {(show === "skipped" ? skipped.length : listed.length) > LIST_MAX && (
                <p className="faint text-caption pl-more">And {(show === "skipped" ? skipped.length : listed.length) - LIST_MAX} more.</p>
              )}
            </div>
            {logos.matched > 0 && (
              <p className="faint text-caption pl-logos">
                Logos matched for {logos.matched} of {logos.matched + logos.missing.length} brand{logos.matched + logos.missing.length === 1 ? "" : "s"}.
                {logos.missing.length > 0 && ` No logo yet for ${logos.missing.slice(0, 4).join(", ")}${logos.missing.length > 4 ? ` and ${logos.missing.length - 4} more` : ""}.`}
              </p>
            )}
            {counts.new > 0 && (
              <label className="check-label">
                <input type="checkbox" checked={addNew} onChange={(e) => setAddNew(e.target.checked)} />
                Add the {counts.new} new item{counts.new === 1 ? "" : "s"} to the catalog
                {!addNew && <span className="faint text-caption">(only items you already have are updated)</span>}
              </label>
            )}
            {counts.same > 0 && <p className="faint text-caption">Unchanged items get today's date, so their prices count as current.</p>}
          </>
        )}

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        {step === "columns" && problem && <p className="pricing-note warn text-caption">{problem}</p>}

        <div className="proposal-foot">
          {step !== "file" && (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => setStep(step === "review" ? "columns" : "file")}>
              Back
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          {step === "columns" && (
            <button type="button" className="btn primary" disabled={!!problem} onClick={review}>
              Review changes
            </button>
          )}
          {step === "review" && (
            <button type="button" className="btn primary" disabled={busy || !toSave.length} onClick={() => void apply()}>
              {busy ? "Updating…" : toSave.length ? `Update catalog (${toSave.length} item${toSave.length === 1 ? "" : "s"})` : "Nothing to update"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
