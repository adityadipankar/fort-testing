import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BomSheet, Option } from "@signal/client";
import {
  BOM_COST_FIELDS,
  BOM_FIELDS,
  LABOUR_LOCATION,
  formatMoney,
  generateBom,
  itemHasContent,
  productLookup,
  relinkChoices,
  relinkDiff,
  resolvePricing,
  sectionLabel,
  sheetBom,
  defaultRelinkChoice,
  type BomSheetDoc,
  type Pricing,
  type Product,
  type RelinkChoice,
  type RelinkRow,
} from "@signal/core";
import { api, newId } from "../api";
import { exportBomSheet } from "../editor/exports";
import type { SaveState } from "../editor/useEditor";
import { BomSums, CostsToggle, useBomCosts } from "../pages/OptionPage";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { BrandMark } from "../ui/Brand";
import type { MenuItem } from "../ui/ContextMenu";
import { confirmDialog } from "../ui/Dialog";
import { EditorLoading } from "../ui/EditorLoading";
import { FileName } from "../ui/FileMenu";
import { HelpMenu } from "../ui/HelpMenu";
import { Icon } from "../ui/Icon";
import { editProjectPricing, pricingText } from "../ui/PricingDialog";
import { SaveStatus } from "../ui/SaveStatus";
import { Select } from "../ui/Select";
import { shareProject } from "../ui/ShareDialog";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";
import { BomGrid, type GridGroup } from "./BomGrid";

interface History {
  past: BomSheetDoc[];
  future: BomSheetDoc[];
}

/**
 * An independent BOM: a project-level sheet edited like a spreadsheet, in
 * sections. One unlinked from a flowmap can be linked back to it, choosing
 * what happens to each difference.
 */
export function BomSheetPage({ sheetId }: { sheetId: string }) {
  const [sheet, setSheet] = useState<BomSheet | null>(null);
  const [doc, setDoc] = useState<BomSheetDoc | null>(null);
  const [name, setName] = useState("");
  const [pricing, setPricing] = useState<Pricing>(() => resolvePricing(undefined));
  const [products, setProducts] = useState<Product[]>([]);
  const [project, setProject] = useState<string>("");
  const [source, setSource] = useState<Option | null>(null);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [history, setHistory] = useState<History>({ past: [], future: [] });
  const [relinking, setRelinking] = useState(false);
  const canEdit = sheet?.access?.role !== "view";

  useEffect(() => {
    let live = true;
    api.bomSheet(sheetId).then(
      async (b) => {
        if (!live) return;
        setSheet(b);
        setDoc(b.doc);
        setName(b.name);
        if (b.pricing) setPricing(b.pricing);
        const [lib, tree, src] = await Promise.all([
          api.library().catch(() => [] as Product[]),
          api.project(b.projectId).catch(() => null),
          b.sourceOptionId ? api.option(b.sourceOptionId).catch(() => null) : Promise.resolve(null),
        ]);
        if (!live) return;
        setProducts(lib);
        setProject(tree?.name ?? "");
        setSource(src);
      },
      () => live && setError("This BOM couldn't be opened. It may have been deleted, or you may not have access."),
    );
    return () => void (live = false);
  }, [sheetId]);

  // ── Save (shortly after each change) ───────────────────────────────────
  const pending = useRef<{ doc?: BomSheetDoc; name?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(0);
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (!patch.doc && !patch.name) return;
    setSaveState("saving");
    saving.current += 1;
    try {
      await api.saveBomSheet(sheetId, patch);
      setSaveState(Object.keys(pending.current).length ? "unsaved" : "saved");
    } catch {
      pending.current = { ...patch, ...pending.current };
      setSaveState(navigator.onLine ? "error" : "offline");
      timer.current = setTimeout(() => void flush(), 5000);
    } finally {
      saving.current -= 1;
    }
  }, [sheetId]);
  const queue = useCallback(
    (patch: { doc?: BomSheetDoc; name?: string }) => {
      pending.current = { ...pending.current, ...patch };
      setSaveState("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 600);
    },
    [flush],
  );
  // Save before the tab closes, and hold it until that is done.
  useEffect(() => {
    const away = (e: BeforeUnloadEvent) => {
      void flush();
      if (saving.current || pending.current.doc || pending.current.name) e.preventDefault();
    };
    window.addEventListener("beforeunload", away);
    return () => (window.removeEventListener("beforeunload", away), void flush());
  }, [flush]);

  const update = (f: (d: BomSheetDoc) => BomSheetDoc) => {
    if (!doc || !canEdit) return;
    const next = f(doc);
    setHistory((h) => ({ past: [...h.past, doc].slice(-100), future: [] }));
    setDoc(next);
    queue({ doc: next });
  };
  const undo = () => {
    if (!doc || !history.past.length) return;
    const prev = history.past[history.past.length - 1]!;
    setHistory((h) => ({ past: h.past.slice(0, -1), future: [doc, ...h.future] }));
    setDoc(prev);
    queue({ doc: prev });
  };
  const redo = () => {
    if (!doc || !history.future.length) return;
    const next = history.future[0]!;
    setHistory((h) => ({ past: [...h.past, doc], future: h.future.slice(1) }));
    setDoc(next);
    queue({ doc: next });
  };
  const rename = (n: string) => {
    setName(n);
    queue({ name: n });
  };

  const bom = useMemo(() => (doc ? sheetBom(doc, pricing) : null), [doc, pricing]);
  const [showCosts, toggleCosts] = useBomCosts();
  const fields = showCosts ? BOM_COST_FIELDS : BOM_FIELDS;
  const groups = useMemo((): GridGroup[] => {
    if (!doc || !bom) return [];
    // Install hours typed on rows add up to labour lines, listed after the sections.
    const labour = bom.lines.filter((l) => l.labour);
    const sum = (ls: typeof labour) => {
      const cur = ls[0]?.total.currency;
      return cur && ls.every((l) => l.total.currency === cur) ? formatMoney({ amount: ls.reduce((n, l) => n + l.total.amount, 0), currency: cur }) : "";
    };
    const labourGroup: GridGroup[] = labour.length ? [{ id: "labour", label: LABOUR_LOCATION, kind: "lines", lines: labour, subtotal: sum(labour) }] : [];
    return doc.sections.map((s): GridGroup => {
      const label = sectionLabel(s, doc);
      const ls = bom.lines.filter((l) => l.location === label);
      const cur = ls[0]?.total.currency;
      const subtotal = cur && ls.every((l) => l.total.currency === cur) ? formatMoney({ amount: ls.reduce((n, l) => n + l.total.amount, 0), currency: cur }) : "";
      return { id: s.id, label, kind: "items", section: true, items: s.items, lineOf: new Map(ls.map((l) => [l.itemId!, l])), subtotal };
    }).concat(labourGroup);
  }, [doc, bom]);

  if (error)
    return (
      <div className="shell">
        <Topbar name="BOM" />
        <div className="empty">{error}</div>
      </div>
    );
  if (!sheet || !doc || !bom) return <EditorLoading kind="bom" />;

  const addSection = () =>
    update((d) => ({ ...d, sections: [...d.sections, { id: newId("bs"), name: `Section ${d.sections.length + 1}`, items: [{ id: newId("bi"), name: "", brand: "", model: "", quantity: 1, priceUnit: "each", unitPrice: { amount: 0, currency: pricing.currency }, category: "accessory", notes: "" }] }] }));
  const removeSection = async (id: string) => {
    const s = doc.sections.find((x) => x.id === id);
    if (!s) return;
    const filled = s.items.filter(itemHasContent).length;
    if (filled && !(await confirmDialog({ title: `Remove ${sectionLabel(s, doc)}?`, body: `Its ${filled} row${filled === 1 ? "" : "s"} go with it. Undo (⌘Z) brings them back.`, action: "Remove section", danger: true }))) return;
    update((d) => ({ ...d, sections: d.sections.filter((x) => x.id !== id) }));
  };
  const download = (format: "csv" | "xlsx") => exportBomSheet(format, doc, { project, name, pricing });

  const fileMenu = (startRename: () => void): MenuItem[] => [
    { label: "Rename", onSelect: startRename, disabled: !canEdit },
    { label: "Duplicate", onSelect: () => void api.duplicateBomSheet(sheetId).then((c) => navigate(`/boms/${c.id}`), () => toast("Couldn't duplicate the BOM.")), disabled: !canEdit },
    "separator",
    { label: "Export as CSV", onSelect: () => download("csv") },
    { label: "Export as Excel", onSelect: () => download("xlsx") },
    "separator",
    ...(source ? [{ label: "Link back to flowmap…", onSelect: () => setRelinking(true), disabled: !canEdit } as MenuItem, { label: "Open flowmap", onSelect: () => navigate(`/options/${source.id}`) } as MenuItem, "separator" as const] : []),
    { label: "Open project", onSelect: () => navigate(`/projects/${sheet.projectId}`) },
    "separator",
    {
      label: "Delete BOM",
      danger: true,
      disabled: !canEdit,
      onSelect: async () => {
        if (!(await confirmDialog({ title: `Delete ${name}?`, body: "Its rows are deleted. Flowmaps and their BOMs stay as they are.", action: "Delete BOM", danger: true }))) return;
        await api.deleteBomSheet(sheetId).then(
          () => navigate(`/projects/${sheet.projectId}`, { replace: true }),
          () => toast("Couldn't delete the BOM."),
        );
      },
    },
  ];
  const count = bom.lines.reduce((n, l) => n + (l.priceUnit === "each" ? l.quantity : 0), 0);

  return (
    <div className="shell">
      <Topbar name={name}>
        <FileName name={name} readOnly={!canEdit} onRename={rename} menu={fileMenu} label="BOM" />
        <div className="grow" />
        {source && canEdit && (
          <button className="btn" onClick={() => setRelinking(true)} title={`Link this BOM back to ${source.name}: compare it with the flowmap and choose what to bring across`}>
            <Icon name="link" size="sm" /> Link back to flowmap
          </button>
        )}
        {canEdit ? (
          <SaveStatus state={saveState} />
        ) : (
          <span className="chip" title="You can open and read this BOM, but not change it.">
            <Icon name="eye" size="sm" /> View only
          </span>
        )}
        <AccountMenu />
        <button className="btn primary" onClick={() => shareProject({ projectId: sheet.projectId, item: "This BOM", path: `/boms/${sheet.id}` })} title="Who has access to this project">
          <Icon name="share" size="sm" /> Share
        </button>
      </Topbar>
      <div className="bom">
        <div className="row">
          <div className="grow">
            <h1 className="text-h3">Bill of materials</h1>
            <div className="muted mt-xs">
              {[project, `${bom.lines.length} lines`].filter(Boolean).join(" · ")} ·{" "}
              {source ? (
                <span className="chip" title="Made from a flowmap's BOM and edited on its own since. Link it back to compare.">
                  <Icon name="split" size="2xs" /> Unlinked from <a {...linkProps(`/options/${source.id}`)}>{source.name}</a>
                </span>
              ) : (
                <span className="chip" title="Not linked to a flowmap: every row is typed, pasted or looked up here.">
                  <Icon name="bom" size="2xs" /> Independent
                </span>
              )}
            </div>
          </div>
          <button className="btn" onClick={() => editProjectPricing(sheet.projectId, canEdit, setPricing)} title="The currency this project's BOMs are shown in, and the taxes added">
            <Icon name="coins" /> {pricingText(pricing)}
          </button>
          <CostsToggle on={showCosts} onToggle={toggleCosts} />
          <button className="btn" onClick={() => download("csv")} title="Download the BOM as CSV">
            <Icon name="download" /> CSV
          </button>
          <button className="btn" onClick={() => download("xlsx")} data-tour="bom-export" title="Download the BOM as an Excel workbook">
            <Icon name="download" /> Excel
          </button>
          {canEdit && (
            <button className="btn" onClick={addSection} title="A new section with its own subtotal (e.g. Displays, Audio, Labour)">
              <Icon name="plus" /> Section
            </button>
          )}
        </div>
        <p className="hint mt-sm">Type in any cell. Tab and Enter move on, Shift selects a block, ⌘C copies it. Paste rows straight from Excel or Google Sheets; with a header row, columns are matched by name.</p>
        {bom.missingRates.length > 0 && (
          <div className="gaps">
            <strong>
              No exchange rate for {bom.missingRates.join(", ")} into {pricing.currency}
            </strong>
            <p className="mt-xs">Those lines stay in their own currency, so there's no single total.</p>
          </div>
        )}
        <BomGrid
          groups={groups}
          headTour="bom-sheet"
          readOnly={!canEdit}
          currency={pricing.currency}
          lockedHint="Labour lines add up the hours typed on each row, at the team's labour rate."
          newItemId={() => newId("bi")}
          onEdit={(edit) => update((d) => ({ ...d, sections: d.sections.map((s) => (edit[s.id] ? { ...s, items: edit[s.id]! } : s)) }))}
          onRenameGroup={(id, n) => update((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, name: n } : s)) }))}
          onRemoveGroup={doc.sections.length > 1 ? (id) => void removeSection(id) : undefined}
          onMessage={(m) => toast(m)}
          onUndo={undo}
          onRedo={redo}
          products={products}
          fields={fields}
          minMargin={pricing.minMarginPercent}
          foot={<BomSums bom={bom} fields={fields} minMargin={pricing.minMarginPercent} />}
        />
        <div className="bom-foot">
          <span className="muted text-caption">
            {count} units · {bom.lines.length} lines
          </span>
          <div className="bom-total">
            <small>{bom.taxes.length ? "Grand total incl. tax" : "Grand total"}</small>
            <strong>{bom.grandTotal ? formatMoney(bom.grandTotal) : bom.currencies.join(" + ") || formatMoney({ amount: 0, currency: pricing.currency })}</strong>
          </div>
        </div>
        <HelpMenu fixed tour="bom" canEdit={canEdit} guide={{ slug: "independent-boms", label: "BOM guide" }} />
      </div>
      {relinking && source && (
        <RelinkDialog
          doc={doc}
          option={source}
          pricing={pricing}
          onClose={() => setRelinking(false)}
          onDone={async (choices) => {
            await flush();
            const out = await api.relinkBomSheet(sheetId, choices);
            toast(`Linked back to ${source.name}`);
            navigate(`/options/${out.optionId}/bom`, { replace: true });
          }}
        />
      )}
    </div>
  );
}

const KIND_LABEL: Record<RelinkRow["kind"], string> = {
  added: "Only in the BOM",
  removed: "Removed in the BOM",
  changed: "Changed in the BOM",
  gone: "No longer on the map",
};
const CHOICE_LABEL: Record<RelinkChoice, string> = {
  map: "Change the flowmap",
  extra: "Keep as an extra line",
  flag: "Flag on the flowmap",
  drop: "Use the flowmap's",
};

/**
 * Linking a sheet back: every difference between it and the flowmap's BOM
 * now, side by side, each with what to do about it. Changes made on the map
 * that still need a hand (placing and wiring new devices) are flagged there.
 */
function RelinkDialog({ doc, option, pricing, onClose, onDone }: { doc: BomSheetDoc; option: Option; pricing: Pricing; onClose: () => void; onDone: (choices: Record<string, RelinkChoice>) => Promise<void> }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [legacy, setLegacy] = useState<Product[] | null>(null);
  const [fresh, setFresh] = useState<Option>(option);
  useEffect(() => {
    void Promise.all([api.products().catch(() => [] as Product[]), api.option(option.id).catch(() => option)]).then(([p, o]) => (setLegacy(p), setFresh(o)));
  }, [option]);
  const rows = useMemo(() => (legacy ? relinkDiff(doc, generateBom(fresh.design, productLookup(legacy), pricing)) : null), [legacy, fresh, doc, pricing]);
  const [choices, setChoices] = useState<Record<string, RelinkChoice>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);
  const approved = fresh.status === "approved";
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      await onDone(choices);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Couldn't link the BOM back. Check the connection and try again.");
      setBusy(false);
    }
  };
  const flagged = rows?.filter((r) => (choices[r.id] ?? defaultRelinkChoice(r)) === "flag" || ((choices[r.id] ?? defaultRelinkChoice(r)) === "map" && r.kind !== "changed")).length ?? 0;
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={() => !busy && onClose()}>
      <div className="modal relink-modal" role="dialog" aria-modal="true" aria-labelledby="relink-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="relink-title" className="text-h4 ellipsis">
              Link back to {option.name}
            </h2>
            <span className="muted text-caption">The BOM follows the flowmap again. Choose what happens to each difference; this BOM file is then removed.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!rows ? (
          <div className="muted">Comparing with the flowmap…</div>
        ) : rows.length === 0 ? (
          <div className="muted">No differences: the BOM matches the flowmap.</div>
        ) : (
          <div className="relink-table">
            <table>
              <thead>
                <tr>
                  <th>Difference</th>
                  <th>Flowmap has</th>
                  <th>BOM has</th>
                  <th>Do</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const c = choices[r.id] ?? defaultRelinkChoice(r);
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="w-medium">{r.label}</div>
                        <div className="muted text-caption">{KIND_LABEL[r.kind]}</div>
                      </td>
                      <td className="text-caption">{r.map || <span className="faint">Nothing</span>}</td>
                      <td className="text-caption">{r.bom || <span className="faint">Nothing</span>}</td>
                      <td>
                        <Select value={c} aria-label={`What to do with ${r.label}`} onChange={(e) => setChoices((m) => ({ ...m, [r.id]: e.target.value as RelinkChoice }))}>
                          {relinkChoices(r).map((x) => (
                            <option key={x} value={x}>
                              {CHOICE_LABEL[x]}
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
        )}
        {rows && rows.length > 0 && (
          <p className="hint">
            Change the flowmap: product swaps and quantities go straight onto the map; new devices land in no area, and devices with cables are left for you. Anything left to do shows as a warning on the flowmap's BOM
            {flagged ? ` (${flagged} here)` : ""}.
          </p>
        )}
        {approved && <div className="auth-error">The flowmap is approved. Reopen it before linking the BOM back.</div>}
        {err && (
          <div className="auth-error" role="alert">
            {err}
          </div>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void go()} disabled={busy || !rows || approved}>
            <Icon name="link" size="sm" /> Link back
          </button>
        </div>
      </div>
    </div>
  );
}

function Topbar({ name, children }: { name: string; children?: ReactNode }) {
  useTabTitle(children ? name : null);
  useEffect(() => {
    const before = document.title;
    document.title = `${name} · RiggStudio`;
    return () => void (document.title = before);
  }, [name]);
  return (
    <header className="topbar">
      <a className="topbar-home" title="Dashboard" aria-label="Go to dashboard" {...linkProps("/")}>
        <BrandMark size={28} neutral />
      </a>
      <nav className="crumbs">{children ? null : <span>{name}</span>}</nav>
      {children}
    </header>
  );
}
