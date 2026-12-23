import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BomSheet, Option, ProjectTree } from "@signal/client";
import { linkedBomPath } from "@signal/client";
import {
  LABOUR_LOCATION,
  formatMoney,
  generateBom,
  itemHasContent,
  type ImportedSection,
  linkDiff,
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
  linkedBoms,
} from "@signal/core";
import { api, newId } from "../api";
import { exportBomSheet } from "../editor/exports";
import type { SaveState } from "../editor/useEditor";
import { BomSums } from "../pages/OptionPage";
import { useBomAttention } from "./attention";
import { useBomColumns } from "./columns";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import type { MenuItem } from "../ui/ContextMenu";
import { confirmDialog } from "../ui/Dialog";
import { EditorHeader } from "../ui/EditorHeader";
import { EditorLoading } from "../ui/EditorLoading";
import { FileName } from "../ui/FileMenu";
import { HelpMenu } from "../ui/HelpMenu";
import { Icon } from "../ui/Icon";
import { ExportButton } from "../ui/ExportButton";
import { editProjectPricing, pricingText } from "../ui/PricingDialog";
import { SaveStatus } from "../ui/SaveStatus";
import { Select } from "../ui/Select";
import { shareProject } from "../ui/ShareDialog";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";
import { BomFoot } from "./BomFoot";
import { ImportButton } from "./ImportButton";
import { BomGrid, type GridGroup } from "./BomGrid";

interface History {
  past: BomSheetDoc[];
  future: BomSheetDoc[];
}

/**
 * An independent BOM: a project-level sheet edited like a spreadsheet, in
 * sections. It can be linked to a flowmap in its project (one unlinked from a
 * flowmap, back to that one), choosing what happens to each difference.
 */
export function BomSheetPage({ sheetId }: { sheetId: string }) {
  const [sheet, setSheet] = useState<BomSheet | null>(null);
  const [doc, setDoc] = useState<BomSheetDoc | null>(null);
  const [name, setName] = useState("");
  const [pricing, setPricing] = useState<Pricing>(() => resolvePricing(undefined));
  const [products, setProducts] = useState<Product[]>([]);
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const project = tree?.name ?? "";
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
        const [lib, inProject, src] = await Promise.all([
          api.library().catch(() => [] as Product[]),
          api.project(b.projectId).catch(() => null),
          b.sourceOptionId ? api.option(b.sourceOptionId).catch(() => null) : Promise.resolve(null),
        ]);
        if (!live) return;
        setProducts(lib);
        setTree(inProject);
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
  // For the message after an import, which outlives this render.
  const undoNow = useRef(undo);
  undoNow.current = undo;
  const rename = (n: string) => {
    setName(n);
    queue({ name: n });
  };

  const bom = useMemo(() => (doc ? sheetBom(doc, pricing) : null), [doc, pricing]);
  const { fields, menu: columnMenu } = useBomColumns();
  const attention = useBomAttention(doc?.sections.flatMap((s) => s.items) ?? []);
  const groups = useMemo((): GridGroup[] => {
    if (!doc || !bom) return [];
    // Install hours typed on rows add up to labour lines, listed after the sections.
    const labour = bom.lines.filter((l) => l.labour);
    const sum = (ls: typeof labour) => {
      const cur = ls[0]?.total.currency;
      return cur && ls.every((l) => l.total.currency === cur) ? formatMoney({ amount: ls.reduce((n, l) => n + l.total.amount, 0), currency: cur }) : "";
    };
    const labourGroup: GridGroup[] = labour.length ? [{ id: "labour", label: LABOUR_LOCATION, icon: "clock", kind: "lines", lines: labour, subtotal: sum(labour) }] : [];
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
  const importRows = (sections: ImportedSection[], from: string) => {
    const rows = sections.reduce((n, s) => n + s.items.length, 0);
    update((d) => ({
      ...d,
      // A BOM nothing has been typed in yet becomes the file; otherwise its rows come after what's here.
      sections: [...(d.sections.some((s) => s.items.some(itemHasContent)) ? d.sections : []), ...sections.map((s) => ({ id: newId("bs"), name: s.name || from, items: s.items }))],
    }));
    toast(`${rows} row${rows === 1 ? "" : "s"} imported`, { label: "Undo", run: () => undoNow.current() });
  };
  const download = async (format: "csv" | "xlsx") => {
    if (await attention.confirmExport()) exportBomSheet(format, doc, { project, name, pricing });
  };

  const flowmaps = tree?.rooms.flatMap((r) => r.options.map((o) => ({ id: o.id, name: o.name, room: r.name }))) ?? [];

  const fileMenu = (startRename: () => void): MenuItem[] => [
    { label: "Rename", onSelect: startRename, disabled: !canEdit },
    { label: "Duplicate", onSelect: () => void api.duplicateBomSheet(sheetId).then((c) => navigate(`/boms/${c.id}`), () => toast("Couldn't duplicate the BOM.")), disabled: !canEdit },
    "separator",
    ...(canEdit ? [{ label: "Currency and tax…", under: pricingText(pricing), icon: "coins", onSelect: () => editProjectPricing(sheet.projectId, true, setPricing) } as MenuItem, "separator" as const] : []),
    ...(source ? [{ label: "Link back to flowmap…", onSelect: () => setRelinking(true), disabled: !canEdit } as MenuItem, { label: "Open flowmap", onSelect: () => navigate(`/options/${source.id}`) } as MenuItem, "separator" as const] : []),
    ...(!source && canEdit && tree ? [{ label: "Link to flowmap…", icon: "link", under: flowmaps.length ? undefined : "No flowmaps in this project", disabled: !flowmaps.length, onSelect: () => setRelinking(true) } as MenuItem, "separator" as const] : []),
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

  return (
    <div className="shell">
      <Topbar name={name} file={<FileName name={name} project={project} readOnly={!canEdit} onRename={rename} menu={fileMenu} label="BOM" kind="bom" />}>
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
        <button className="btn" onClick={() => shareProject({ projectId: sheet.projectId, item: "This BOM", path: `/boms/${sheet.id}` })} title="Who has access to this project">
          <Icon name="share" size="sm" /> Share
        </button>
      </Topbar>
      <div className="bom on-desk">
        <div className="bom-top">
          <div className="row bom-bar">
            {source ? (
              <span className="chip" title="Made from a flowmap's BOM and edited on its own since. Link it back to compare.">
                <Icon name="split" size="2xs" /> Unlinked from <a {...linkProps(`/options/${source.id}`)}>{source.name}</a>
              </span>
            ) : (
              <span className="chip" title="Not linked to a flowmap: every row is typed, pasted or looked up here.">
                <Icon name="bom" size="2xs" /> Independent
              </span>
            )}
            {attention.button}
            <span className="grow" />
            {canEdit && <ImportButton currency={pricing.currency} onImport={importRows} title="Add rows from a CSV file or an Excel workbook" />}
            <ExportButton onExport={(f) => void download(f)} data-tour="bom-export" title="Download the BOM as a CSV file or an Excel workbook" />
            {canEdit && (
              <button className="btn" onClick={addSection} title="A new section with its own subtotal (e.g. Displays, Audio, Labor)">
                <Icon name="plus" /> Section
              </button>
            )}
          </div>
        </div>
        {bom.missingRates.length > 0 && (
          <div className="gaps">
            <strong>
              No exchange rate for {bom.missingRates.join(", ")} into {pricing.currency}
            </strong>
            <p className="mt-xs">Those lines stay in their own currency, so there's no single total.</p>
          </div>
        )}
        <h1 className="text-h4 bom-title">Bill of materials</h1>
        <BomGrid
          groups={groups}
          headTour="bom-sheet"
          readOnly={!canEdit}
          currency={pricing.currency}
          lockedHint="Adds up the install hours above"
          newItemId={() => newId("bi")}
          onEdit={(edit) => update((d) => ({ ...d, sections: d.sections.map((s) => (edit[s.id] ? { ...s, items: edit[s.id]! } : s)) }))}
          onRenameGroup={(id, n) => update((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, name: n } : s)) }))}
          onRemoveGroup={doc.sections.length > 1 ? (id) => void removeSection(id) : undefined}
          onMessage={(m) => toast(m)}
          onUndo={undo}
          onRedo={redo}
          products={products}
          fields={fields}
          columnMenu={columnMenu}
          goTo={attention.goTo}
          minMargin={pricing.minMarginPercent}
          foot={<BomSums bom={bom} fields={fields} minMargin={pricing.minMarginPercent} />}
        />
        {canEdit && <p className="hint">Type in any cell. Tab and Enter move on, Shift selects a block, ⌘C copies it. Paste rows straight from Excel or Google Sheets; with a header row, columns are matched by name.</p>}
        <BomFoot bom={bom} fallback={formatMoney({ amount: 0, currency: pricing.currency })} />
        <HelpMenu fixed tour="bom" canEdit={canEdit} guide={{ slug: "independent-boms", label: "BOM guide" }} />
      </div>
      {relinking && (
        <RelinkDialog
          doc={doc}
          back={source}
          flowmaps={flowmaps}
          pricing={pricing}
          onClose={() => setRelinking(false)}
          onDone={async (option, choices) => {
            await flush();
            const out = await api.relinkBomSheet(sheetId, choices, source ? undefined : option.id);
            toast(`Linked to ${option.name}`);
            navigate(linkedBomPath(out.optionId, out.bomId), { replace: true });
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
 * Linking a sheet, back to its flowmap (`back`) or to one picked from the
 * project: every difference between it and the flowmap's BOM now, side by side, each with what to do about it. Changes made on the map
 * that still need a hand (placing and wiring new devices) are flagged there.
 */
function RelinkDialog({ doc, back, flowmaps, pricing, onClose, onDone }: { doc: BomSheetDoc; back: Option | null; flowmaps: { id: string; name: string; room: string }[]; pricing: Pricing; onClose: () => void; onDone: (option: Option, choices: Record<string, RelinkChoice>) => Promise<void> }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [legacy, setLegacy] = useState<Product[] | null>(null);
  const [choices, setChoices] = useState<Record<string, RelinkChoice>>({});
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState(back?.id ?? (flowmaps.length === 1 ? flowmaps[0]!.id : ""));
  const [fresh, setFresh] = useState<Option | null>(null);
  useEffect(() => {
    if (!picked) return;
    let live = true;
    setFresh(null);
    setChoices({});
    setErr("");
    void Promise.all([api.products().catch(() => [] as Product[]), api.option(picked).catch(() => back)]).then(([p, o]) => {
      if (!live) return;
      setLegacy(p);
      if (o) setFresh(o);
      else setErr("Couldn't open that flowmap. Check the connection and try again.");
    });
    return () => void (live = false);
  }, [picked, back]);
  const rows = useMemo(() => {
    if (!legacy || !fresh) return null;
    const mapBom = generateBom(fresh.design, productLookup(legacy), pricing);
    return back ? relinkDiff(doc, mapBom) : linkDiff(doc, mapBom).rows;
  }, [legacy, fresh, doc, pricing, back]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);
  const approved = fresh?.status === "approved";
  const go = async () => {
    if (!fresh) return;
    setBusy(true);
    setErr("");
    try {
      await onDone(fresh, choices);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Couldn't link the BOM. Check the connection and try again.");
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
              {back ? `Link back to ${back.name}` : "Link to a flowmap"}
            </h2>
            <span className="muted text-caption">{back
                ? "The BOM follows the flowmap again. Choose what happens to each difference; this BOM file is then removed."
                : "The BOM follows the flowmap from then on, and gets everything on it. This file becomes one of the flowmap's BOMs."}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!back && (
          <label className="field">
            Flowmap
            <Select value={picked} disabled={busy} onChange={(e) => setPicked(e.target.value)}>
              {!picked && <option value="">Choose a flowmap</option>}
              {flowmaps.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {f.room}
                </option>
              ))}
            </Select>
          </label>
        )}
        {fresh && linkedBoms(fresh.design).length > 0 && <p className="hint">{fresh.name} already has {linkedBoms(fresh.design).map((b) => b.name).join(", ")}. This is linked as another BOM beside it.</p>}
        {!picked || (err && !fresh) ? null : !rows ? (
          <div className="muted">Comparing with the flowmap…</div>
        ) : rows.length === 0 ? (
          <div className="muted">{back ? "No differences: the BOM matches the flowmap." : "Nothing to decide: every row here is already on the flowmap."}</div>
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
                        <div className="muted text-caption">{back || r.kind !== "changed" ? KIND_LABEL[r.kind] : "Different in the BOM"}</div>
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
        {approved && <div className="auth-error">The flowmap is approved. Reopen it before linking the BOM.</div>}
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
            <Icon name="link" size="sm" /> {back ? "Link back" : "Link"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The header, as in every editor; before the BOM has loaded (no `file`), a plain bar with its name. */
function Topbar({ name, file, children }: { name: string; file?: ReactNode; children?: ReactNode }) {
  useTabTitle(file ? name : null);
  return <EditorHeader left={file ?? <span>{name}</span>} right={children} />;
}
