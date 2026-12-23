import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import type { BomSheet, BomSheetSummary, Option, Proposal, ProposalChoice, ProposalClientLinkStatus, ProjectTree, Room } from "@signal/client";
import { linkedBomsOf } from "@signal/client";
import { BillingDialog } from "../invoice/BillingDialog";
import { docFont } from "../ui/docFont";
import { ClientLinkDialog } from "./ClientLinkDialog";
import {
  latestRevision,
  COVER_ABSTRACTS,
  COVER_PHOTOS,
  COVER_PICTURES,
  COVER_PRESETS,
  COVER_SKETCHES,
  coverPicture,
  DEFAULT_PAGE_FOOTER,
  DEFAULT_PAGE_HEADER,
  PAPER_SIZES,
  PAPER_SIZE_IDS,
  PROPOSAL_BLOCK_LABEL,
  blockOptionId,
  countedFlowmapIds,
  diffPricedSnapshots,
  emptyDesign,
  formatMoney,
  formatMoneyDelta,
  productLookup,
  type CoverPresetId,
  type PageBackground,
  type PaperSize,
  type Pricing,
  type Product,
  type ProposalBlock,
  type ProposalDoc,
  type RichNode,
  bomView,
  linkedBoms,
} from "@signal/core";
import { DESK_CSS, proposalPricedSnapshot, proposalSums, proposalTiers, renderProposal, type ProposalSums, type ProposalTier, type ProposalDocRoom, type ProposalPage as DrawnPage } from "@signal/report";
import { palette, print, size } from "@signal/tokens";
import { api, isPlanLimit } from "../api";
import { Field } from "../editor/PropertiesPanel";
import type { SaveState } from "../editor/useEditor";
import { STATUS_LABEL } from "../pages/OptionPage";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { confirmDialog } from "../ui/Dialog";
import { EditorHeader, HEAD_ROOM } from "../ui/EditorHeader";
import { EditorLoading } from "../ui/EditorLoading";
import { FileName } from "../ui/FileMenu";
import { HelpMenu } from "../ui/HelpMenu";
import { Icon } from "../ui/Icon";
import { PanelHandle, usePanelWidths } from "../ui/PanelResize";
import { printHtml } from "../ui/printFrame";
import { SaveStatus } from "../ui/SaveStatus";
import { Select } from "../ui/Select";
import { shareProject } from "../ui/ShareDialog";
import { toast } from "../ui/Toast";
import { CompanyPanel } from "../ui/CompanyPanel";
import { useTeamChanged } from "../ui/SettingsDialog";
import { PageFooterFields, PageHeaderFields } from "./PageLineFields";
import { BudgetTierSettings } from "./BudgetTierSettings";
import { ChoiceDialog, waitingChoice } from "./ChoiceDialog";
import { DiscountSettings } from "./DiscountSettings";
import { RichTextEditor } from "./RichTextEditor";
import { revisionsDialog } from "../ui/RevisionsDialog";

const PX_PER_MM = 96 / 25.4;
const THUMB_W = 132;
/** Page thumbnails grow and shrink with the Pages pane. */
const thumbWidth = (paneW: number) => THUMB_W + paneW - size["sidebar-w"];
let seq = 0;
const newBlockId = () => `pb_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Where a built-in cover picture is served (apps/web/public/proposal-covers). Absolute, so printing frames load it too. */
const coverUrl = (file: string) => new URL(`/proposal-covers/${file}`, window.location.origin).href;
const PRESET_IMAGES: Record<string, string> = Object.fromEntries(COVER_PICTURES.map((p) => [p.key, coverUrl(p.file)]));
/** Where the brand logo library is served (apps/web/public/brand-logos), absolute for the same reason. */
const BRAND_LOGOS = new URL("/brand-logos/", window.location.origin).href;
const EMPTY_TEXT: RichNode = { type: "doc", content: [{ type: "paragraph" }] };

/** What's picked in the page list: the cover, a block, or nothing (document settings). */
type Selection = { kind: "cover" } | { kind: "block"; id: string } | null;

/**
 * The proposal editor: page thumbnails on the left (drag a part to move it,
 * like Preview), the PDF as it will print in the middle, and the picked
 * page's settings, or the document's, on the right. Sketches, flowmaps and
 * BOMs are drawn from the live designs every time.
 */
export function ProposalPage({ proposalId }: { proposalId: string }) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [shareMenu, setShareMenu] = useState<{ x: number; y: number } | null>(null);
  const [clientLinkOpen, setClientLinkOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  // Whether the client accepted it by its link: the acceptance page then carries their name and the date.
  const [clientStatus, setClientStatus] = useState<ProposalClientLinkStatus | null>(null);
  useEffect(() => {
    api.proposalClientLink(proposalId).then(setClientStatus, () => undefined);
  }, [proposalId]);
  // The client's choice between budget tiers: its link, and what came back.
  const [choice, setChoice] = useState<ProposalChoice | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  useEffect(() => {
    api.proposalChoice(proposalId).then(setChoice, () => undefined);
  }, [proposalId]);
  const waiting = waitingChoice(choice);
  const choiceUrl = choice?.link && !choice.link.expired && choice.answers[0]?.state !== "approved" ? choice.link.url || undefined : undefined;
  const [doc, setDoc] = useState<ProposalDoc | null>(null);
  const [name, setName] = useState("");
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [rooms, setRooms] = useState<Record<string, Room>>({});
  const [options, setOptions] = useState<Record<string, Option>>({});
  // BOM sheets the proposal shows (full), and every sheet in the project (to add).
  const [sheets, setSheets] = useState<Record<string, BomSheet>>({});
  const [sheetList, setSheetList] = useState<BomSheetSummary[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [sel, setSel] = useState<Selection>(null);
  const panelW = usePanelWidths();
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const canEdit = proposal?.access?.role !== "view";

  // ── Load ────────────────────────────────────────────────────────────────
  useEffect(() => {
    let live = true;
    api.proposal(proposalId).then(
      async (p) => {
        if (!live) return;
        setProposal(p);
        setDoc(p.doc);
        setName(p.name);
        setImages(p.images);
        const [t, prods, list] = await Promise.all([api.project(p.projectId), api.products().catch(() => [] as Product[]), api.bomSheets(p.projectId).catch(() => [] as BomSheetSummary[])]);
        if (!live) return;
        setTree(t);
        setProducts(prods);
        setSheetList(list);
      },
      () => live && setError("This proposal couldn't be opened. It may have been deleted, or you may not have access."),
    );
    return () => void (live = false);
  }, [proposalId]);

  // Company details, logo or website saved in Settings: redraw with them, leaving the edits here alone.
  useTeamChanged(() => {
    api.proposal(proposalId).then((n) => setProposal((p) => p && { ...p, company: n.company, logoUrl: n.logoUrl }), () => undefined);
  });

  // Fetch the sketches, flowmaps and BOM sheets the proposal shows (and keep what's fetched).
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!doc) return;
    for (const b of doc.blocks) {
      const optionId = blockOptionId(b);
      const key = b.kind === "sketch" ? `r:${b.roomId}` : optionId ? `o:${optionId}` : b.kind === "bomSheet" ? `s:${b.sheetId}` : "";
      if (!key || asked.current.has(key)) continue;
      asked.current.add(key);
      if (b.kind === "sketch") api.room(b.roomId).then((r) => setRooms((m) => ({ ...m, [r.id]: r })), () => undefined);
      else if (optionId) api.option(optionId).then((o) => setOptions((m) => ({ ...m, [o.id]: o })), () => undefined);
      else if (b.kind === "bomSheet") api.bomSheet(b.sheetId).then((sh) => setSheets((m) => ({ ...m, [sh.id]: sh })), () => undefined);
    }
  }, [doc]);
  // A part is ready to draw once what it shows has arrived.
  const arrived = useCallback(
    (b: ProposalBlock) => {
      const optionId = blockOptionId(b);
      return b.kind === "sketch" ? !!rooms[b.roomId] : optionId ? !!options[optionId] : b.kind === "bomSheet" ? !!sheets[b.sheetId] : true;
    },
    [rooms, options, sheets],
  );

  // ── Save (shortly after each change) ───────────────────────────────────
  const pending = useRef<{ doc?: ProposalDoc; name?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(0);
  const flush = useCallback(async () => {
    const patch = pending.current;
    pending.current = {};
    if (!patch.doc && !patch.name) return;
    setSaveState("saving");
    saving.current += 1;
    try {
      const saved = await api.saveProposal(proposalId, patch);
      setImages((m) => ({ ...saved.images, ...m }));
      setSaveState(Object.keys(pending.current).length ? "unsaved" : "saved");
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      setSaveState(navigator.onLine ? "error" : "offline");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 5000);
      void e;
    } finally {
      saving.current -= 1;
    }
  }, [proposalId]);
  const queue = useCallback(
    (patch: { doc?: ProposalDoc; name?: string }) => {
      pending.current = { ...pending.current, ...patch };
      setSaveState("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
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
  const update = useCallback(
    (f: (d: ProposalDoc) => ProposalDoc) =>
      setDoc((d) => {
        if (!d) return d;
        const next = f(d);
        queue({ doc: next });
        return next;
      }),
    [queue],
  );
  const rename = (n: string) => {
    setName(n);
    queue({ name: n });
  };

  // ── Draw ────────────────────────────────────────────────────────────────
  const shownDoc = useDeferredValue(doc);
  const lookup = useMemo(() => productLookup(products), [products]);
  const drawn = useMemo(() => {
    if (!shownDoc || !tree) return null;
    const roomMap: Record<string, ProposalDocRoom> = {};
    for (const r of tree.rooms) {
      const full = rooms[r.id];
      roomMap[r.id] = { name: r.name, code: r.code, description: r.description, survey: full?.survey ?? emptyDesign() };
    }
    const flowmaps = Object.fromEntries(
      Object.values(options).map((o) => [o.id, { name: o.name, roomId: o.roomId, status: STATUS_LABEL[o.status], version: o.version, design: o.design }]),
    );
    const bomSheets = Object.fromEntries(Object.values(sheets).map((sh) => [sh.id, { name: sh.name, doc: sh.doc }]));
    // Parts whose design hasn't arrived yet are left out until it does.
    const ready = { ...shownDoc, blocks: shownDoc.blocks.filter(arrived) };
    const input = {
      doc: ready,
      name,
      // The owning team and the creator, whoever has the proposal open: the same as the client's link.
      companyName: proposal?.company?.name,
      companyLogo: proposal?.logoUrl ?? undefined,
      brandLogos: BRAND_LOGOS,
      companyWebsite: proposal?.company?.details.website,
      companyLegalName: proposal?.company?.details.legalName,
      companyAddress: proposal?.company?.details.address,
      preparedBy: proposal?.createdByName || undefined,
      project: { name: tree.name, client: tree.client, site: tree.site, description: tree.description },
      rooms: roomMap,
      flowmaps,
      bomSheets,
      lookup,
      pricing: tree.resolvedPricing,
      images: { ...PRESET_IMAGES, ...images },
      madeWith: proposal?.madeWith ?? false,
      font: docFont(proposal?.font),
      accepted: clientStatus?.accepted ?? undefined,
      acceptances: [...(clientStatus?.acceptances ?? [])].reverse().map((a) => ({ id: a.id, name: a.name, at: a.at, snapshot: a.snapshot })),
      choiceUrl,
    };
    return { input, render: renderProposal(input) };
  }, [shownDoc, tree, rooms, options, sheets, arrived, lookup, images, name, proposal?.createdByName, proposal?.madeWith, proposal?.logoUrl, proposal?.company, proposal?.font, clientStatus?.accepted, clientStatus?.acceptances, choiceUrl]);
  // Changed since the client accepted: the priced lines now against the accepted ones.
  const baseline = clientStatus?.acceptances?.[0];
  const sinceAccepted = useMemo(() => {
    if (!baseline || !drawn) return null;
    // Wait for every flowmap's design and sheet, or missing ones would read as removed.
    if (shownDoc?.blocks.some((b) => b.kind !== "sketch" && !arrived(b))) return null;
    const diff = diffPricedSnapshots(baseline.snapshot, proposalPricedSnapshot(drawn.input));
    return diff.changed ? diff : null;
  }, [baseline, drawn, shownDoc, arrived]);
  const render = drawn?.render;
  // The totals and tiers, with the team's margins, for the Investment page's settings.
  const onInvestment = sel?.kind === "block" && doc?.blocks.find((b) => b.id === sel.id)?.kind === "investment";
  const sums = useMemo(() => (drawn && onInvestment ? proposalSums(drawn.input) : null), [drawn, onInvestment]);
  const tiers = useMemo(() => (drawn && onInvestment ? (proposalTiers(drawn.input)?.tiers ?? null) : null), [drawn, onInvestment]);

  // ── Downloads ───────────────────────────────────────────────────────────
  const [busy, setBusy] = useState(false);
  const download = async (layout: "pages" | "spreads") => {
    if (!drawn || !tree) return;
    setBusy(true);
    try {
      const html = layout === "pages" ? drawn.render.html : renderProposal({ ...drawn.input, layout: "spreads" }).html;
      await printHtml(html);
      void api.exported("project", tree.id, "pdf", "proposal");
    } catch {
      toast("Couldn't build the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };

  // ── Blocks ──────────────────────────────────────────────────────────────
  const selectedBlock = sel?.kind === "block" ? doc?.blocks.find((b) => b.id === sel.id) : undefined;
  const insert = (b: ProposalBlock) => {
    update((d) => {
      const at = selectedBlock ? d.blocks.findIndex((x) => x.id === selectedBlock.id) + 1 : d.blocks.length;
      const blocks = [...d.blocks];
      blocks.splice(at, 0, b);
      return { ...d, blocks };
    });
    setSel({ kind: "block", id: b.id });
  };
  const patchBlock = (id: string, patch: Partial<ProposalBlock>) =>
    update((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as ProposalBlock) : b)) }));
  const removeBlock = (id: string) => {
    const i = doc?.blocks.findIndex((b) => b.id === id) ?? -1;
    update((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }));
    const next = doc?.blocks[i + 1] ?? doc?.blocks[i - 1];
    setSel(next && next.id !== id ? { kind: "block", id: next.id } : null);
  };
  const duplicateBlock = (id: string) => {
    const b = doc?.blocks.find((x) => x.id === id);
    if (!b) return;
    const copy = { ...structuredClone(b), id: newBlockId() } as ProposalBlock;
    if (copy.kind === "text") copy.title = `${copy.title} copy`;
    update((d) => {
      const blocks = [...d.blocks];
      blocks.splice(blocks.findIndex((x) => x.id === id) + 1, 0, copy);
      return { ...d, blocks };
    });
    setSel({ kind: "block", id: copy.id });
  };
  const move = (id: string, beforeId: string | null) =>
    update((d) => {
      const b = d.blocks.find((x) => x.id === id);
      if (!b || id === beforeId) return d;
      const rest = d.blocks.filter((x) => x.id !== id);
      const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
      rest.splice(at < 0 ? rest.length : at, 0, b);
      return { ...d, blocks: rest };
    });
  const nudge = (id: string, by: -1 | 1) => {
    if (!doc) return;
    const i = doc.blocks.findIndex((b) => b.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= doc.blocks.length) return;
    move(id, by < 0 ? doc.blocks[j]!.id : (doc.blocks[j + 1]?.id ?? null));
  };

  // Delete / Backspace removes the picked part; ⌘↑ / ⌘↓ move it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable='true']") || sel?.kind !== "block" || !canEdit) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeBlock(sel.id);
      } else if ((e.metaKey || e.ctrlKey) && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        nudge(sel.id, e.key === "ArrowUp" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Add-page menu ───────────────────────────────────────────────────────
  const [addAt, setAddAt] = useState<{ x: number; y: number } | null>(null);
  // Flowmap pages: the drawing for any flowmap; its BOM, cables and racks once it has a BOM.
  const flowmapItems = (kind: "flowmap" | "bom" | "cables" | "racks"): MenuItem[] =>
    (tree?.rooms ?? []).flatMap((r) =>
      r.options
        .filter((o) => kind === "flowmap" || linkedBomsOf(o).length)
        .flatMap((o): MenuItem[] =>
          kind === "bom"
            ? linkedBomsOf(o).map((b) => ({ label: `${r.name} · ${b.name}`, onSelect: () => insert({ id: newBlockId(), kind, optionId: o.id, ...(b.id ? { bomId: b.id } : {}) }) }))
            : [{ label: `${r.name} · ${o.name}`, onSelect: () => insert({ id: newBlockId(), kind, optionId: o.id }) }],
        ),
    );
  const sheetItems: MenuItem[] = sheetList.map((sh) => ({ label: sh.name, onSelect: () => insert({ id: newBlockId(), kind: "bomSheet", sheetId: sh.id }) }));
  const has = (kind: ProposalBlock["kind"]) => !!doc?.blocks.some((b) => b.kind === kind);
  const addItems: MenuItem[] = [
    { label: "Text page", onSelect: () => insert({ id: newBlockId(), kind: "text", title: "New page", body: EMPTY_TEXT }) },
    { label: "Blank page", onSelect: () => insert({ id: newBlockId(), kind: "blank" }) },
    "separator",
    { label: "Sketch", items: (tree?.rooms ?? []).map((r) => ({ label: r.name, onSelect: () => insert({ id: newBlockId(), kind: "sketch", roomId: r.id }) })), disabled: !tree?.rooms.length },
    { label: "Flowmap", items: flowmapItems("flowmap"), disabled: !flowmapItems("flowmap").length },
    { label: "Bill of materials", items: flowmapItems("bom"), disabled: !flowmapItems("bom").length },
    { label: "BOM sheets", items: sheetItems, disabled: !sheetItems.length },
    { label: "Rack layout", items: flowmapItems("racks"), disabled: !flowmapItems("racks").length },
    { label: "Cable schedule", items: flowmapItems("cables"), disabled: !flowmapItems("cables").length },
    "separator",
    { label: "Contents & Summary", onSelect: () => insert({ id: newBlockId(), kind: "contents" }), disabled: has("contents") },
    { label: "Investment", onSelect: () => insert({ id: newBlockId(), kind: "investment" }) },
    { label: "Acceptance", onSelect: () => insert({ id: newBlockId(), kind: "acceptance" }) },
    ...(baseline ? [{ label: "Change order", onSelect: () => insert({ id: newBlockId(), kind: "changeOrder", acceptanceId: baseline.id }) } satisfies MenuItem] : []),
  ];
  // Add a change order against the latest acceptance, after the acceptance page (or at the end).
  const addChangeOrder = () => {
    if (!baseline || !doc) return;
    const had = doc.blocks.find((b) => b.kind === "changeOrder" && (b.acceptanceId ?? baseline.id) === baseline.id);
    if (had) return setSel({ kind: "block", id: had.id });
    const b: ProposalBlock = { id: newBlockId(), kind: "changeOrder", acceptanceId: baseline.id };
    update((d) => {
      const blocks = [...d.blocks];
      const at = blocks.map((x) => x.kind).lastIndexOf("acceptance");
      blocks.splice(at < 0 ? blocks.length : at + 1, 0, b);
      return { ...d, blocks };
    });
    setSel({ kind: "block", id: b.id });
  };

  // ── Page list: drag a part to move it ──────────────────────────────────
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; id: string } | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const pick = (s: Selection, page?: number) => {
    setSel(s);
    if (page !== undefined) preview.current?.scrollTo(page);
  };

  if (error)
    return (
      <div className="shell">
        <Topbar name="Proposal" />
        <div className="empty">{error}</div>
      </div>
    );
  if (!proposal || !doc || !tree || !render) return <EditorLoading kind="proposal" />;

  const fileMenu = (startRename: () => void): MenuItem[] => [
    ...(canEdit ? [{ label: "Rename", onSelect: startRename }] : []),
    ...(canEdit ? [{
      label: "Duplicate",
      onSelect: () => void api.duplicateProposal(proposalId).then((c) => navigate(`/proposals/${c.id}`), (e) => isPlanLimit(e) || toast("Couldn't duplicate the proposal.")),
    }] : []),
    {
      label: "Revisions…",
      detail: latestRevision(doc.revisions)?.rev,
      onSelect: () => revisionsDialog({ what: "Proposal", revisions: doc.revisions ?? [], readOnly: !canEdit, onSave: (revisions) => update((d) => ({ ...d, revisions })) }),
    },
    "separator",
    { label: "Open project", onSelect: () => navigate(`/projects/${proposal.projectId}`) },
    ...(canEdit ? (["separator", {
      label: "Delete proposal",
      danger: true,
      onSelect: async () => {
        if (!(await confirmDialog({ title: `Delete ${name}?`, body: "The sketches, flowmaps and BOMs it shows stay in the project.", action: "Delete proposal", danger: true }))) return;
        await api.deleteProposal(proposalId).then(
          () => navigate(`/projects/${proposal.projectId}`, { replace: true }),
          () => toast("Couldn't delete the proposal."),
        );
      },
    }] as MenuItem[]) : []),
  ];

  const groups = groupPages(render.pages);
  const pxW = render.widthMm * PX_PER_MM;
  const pxH = render.heightMm * PX_PER_MM;
  const missing = doc.blocks.filter((b) => {
    const optionId = blockOptionId(b);
    return b.kind === "sketch"
      ? !tree.rooms.some((r) => r.id === b.roomId)
      : optionId
        ? !tree.rooms.some((r) => r.options.some((o) => o.id === optionId))
        : b.kind === "bomSheet"
          ? !sheetList.some((sh) => sh.id === b.sheetId)
          : false;
  }).length;
  // BOM pages whose flowmap has no BOM: a warning on the page in the list.
  const noBom = new Set(doc.blocks.flatMap((b) => (b.kind === "bom" && options[b.optionId] && !bomView(options[b.optionId]!.design, b.bomId).bom ? [b.id] : [])));
  // Add a flowmap's other page after a part (or pick it, when the proposal has it already).
  const addAfter = (after: string, kind: "flowmap" | "cables" | "racks", optionId: string) => {
    const had = doc.blocks.find((b) => b.kind === kind && b.optionId === optionId);
    if (had) return setSel({ kind: "block", id: had.id });
    const b = { id: newBlockId(), kind, optionId } as ProposalBlock;
    update((d) => {
      const blocks = [...d.blocks];
      blocks.splice(blocks.findIndex((x) => x.id === after) + 1, 0, b);
      return { ...d, blocks };
    });
    setSel({ kind: "block", id: b.id });
  };

  return (
    <div className="shell folded" style={{ "--left-w": `${panelW.width("pages")}px`, "--right-w": `${panelW.width("doc")}px` } as CSSProperties}>
      <Topbar name={name} rightW={canEdit ? panelW.width("doc") : null} file={<FileName name={name} project={tree.name} readOnly={!canEdit} onRename={rename} menu={fileMenu} label="Proposal" kind="proposal" />}>
        {canEdit ? (
          <SaveStatus state={saveState} />
        ) : (
          <span className="chip" title="You can open and read this proposal, but not change it.">
            <Icon name="eye" size="sm" /> View only
          </span>
        )}
        <AccountMenu />
        {doc.booklet && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => void download("spreads")}
            title="Two pages to a sheet, in the order that folds into a booklet. Print double-sided, flipping on the short edge, then fold and staple."
          >
            <Icon name="booklet" size="sm" /> <span className="booklet-label">Print as booklet</span>
          </button>
        )}
        <button className="btn" disabled={busy} onClick={() => void download("pages")} title="Save the proposal as a PDF (opens the print dialog: choose Save as PDF)">
          <Icon name="pdf" size="sm" /> <span className="btn-label">Download PDF</span>
        </button>
        <button
          className="btn primary"
          data-tour="proposal-share"
          aria-haspopup="menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setShareMenu({ x: r.right - 220, y: r.bottom + 4 });
          }}
          title="Share with your team, or send your client a link to read and accept it"
        >
          <Icon name="share" size="sm" /> Share
        </button>
        {shareMenu && (
          <ContextMenu
            at={shareMenu}
            label="Share"
            onClose={() => setShareMenu(null)}
            items={[
              { label: "Team access…", onSelect: () => shareProject({ projectId: proposal.projectId, item: "This proposal", path: `/proposals/${proposal.id}` }) },
              { label: clientStatus?.accepted ? `Client link (accepted by ${clientStatus.accepted.name})…` : clientStatus?.link ? "Client link (sent)…" : "Client link…", onSelect: () => setClientLinkOpen(true) },
              ...(choice?.available || choice?.link || choice?.answers.length ? [{ label: waiting ? `Client choice (${waiting.name} sent one)…` : choice.link ? "Client choice (sent)…" : "Client choice…", onSelect: () => setChoiceOpen(true) }] : []),
              ...(clientStatus?.accepted ? [{ label: "Billing and invoices…", onSelect: () => setBillingOpen(true) }] : []),
            ]}
          />
        )}
        {clientLinkOpen && <ClientLinkDialog proposalId={proposal.id} canEdit={canEdit} onClose={() => setClientLinkOpen(false)} onChange={setClientStatus} />}
        {choiceOpen && (
          <ChoiceDialog
            proposalId={proposal.id}
            choice={choice}
            pricing={tree.resolvedPricing}
            canEdit={canEdit}
            onClose={() => setChoiceOpen(false)}
            onChange={setChoice}
            onApproved={() => Object.keys(options).forEach((id) => void api.option(id).then((o) => setOptions((m) => ({ ...m, [o.id]: o })), () => undefined))}
          />
        )}
        {billingOpen && <BillingDialog proposalId={proposal.id} projectId={proposal.projectId} canEdit={canEdit} onClose={() => setBillingOpen(false)} />}
      </Topbar>

      <div className={`workspace pp-workspace${canEdit ? "" : " no-right"}`}>
        <PanelHandle side="pages" width={panelW.width("pages")} other={canEdit ? panelW.width("doc") : 0} onResize={(w) => panelW.set("pages", w)} />
        {canEdit && <PanelHandle side="doc" width={panelW.width("doc")} other={panelW.width("pages")} onResize={(w) => panelW.set("doc", w)} />}
        <aside className="panel left pp-pages" data-tour="proposal-pages" aria-label="Pages">
          <div className="panel-head">
            <span className="grow">Pages</span>
            <span className="faint w-regular">{render.pages.length}</span>
            {canEdit && (
              <button className="icon-btn" title="Add a page" aria-label="Add a page" onClick={(e) => setAddAt({ x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom })}>
                <Icon name="plus" size="sm" />
              </button>
            )}
          </div>
          <PageList
            groups={groups}
            head={render.head}
            pxW={pxW}
            pxH={pxH}
            thumbW={thumbWidth(panelW.width("pages"))}
            sel={sel}
            canEdit={canEdit}
            onPick={pick}
            warn={noBom}
            onMove={move}
            onMenu={(id, at) => canEdit && setMenu({ id, at })}
          />
        </aside>

        <main className="stage pp-stage" data-tour="proposal-stage">
          {waiting && (
            <div className="pp-banner" role="status">
              <Icon name="info" size="sm" />
              <span className="grow">
                {waiting.name} sent their choice of options: {formatMoney(waiting.total)}.
              </span>
              <button className="btn" onClick={() => setChoiceOpen(true)}>
                Review
              </button>
            </div>
          )}
          {!waiting && sinceAccepted && baseline && (
            <div className="pp-banner" role="status">
              <Icon name="info" size="sm" />
              <span className="grow">
                This proposal has changed since {tree.client || baseline.name} accepted it on {new Date(baseline.at).toLocaleDateString(undefined, { dateStyle: "medium" })}
                {sinceAccepted.delta ? `: ${formatMoneyDelta(sinceAccepted.delta)}` : ""}.
              </span>
              {canEdit && !doc.blocks.some((b) => b.kind === "changeOrder" && (b.acceptanceId ?? baseline.id) === baseline.id) && (
                <button className="btn" onClick={addChangeOrder}>
                  Add a change order
                </button>
              )}
            </div>
          )}
          <Preview ref={preview} head={render.head} pages={render.pages} pxW={pxW} onPick={(blockId, kind) => setSel(kind === "cover" ? { kind: "cover" } : blockId ? { kind: "block", id: blockId } : null)}
            sel={sel}
            headRoom={!canEdit}
          />
          <HelpMenu tour="proposal" canEdit={canEdit} guide={{ slug: "build-a-proposal", label: "Proposal guide" }} />
        </main>

        {/* Settings, for people who can change them. View-only people see the pages alone. */}
        {canEdit && <aside className="panel right pp-inspector" data-tour="proposal-settings" aria-label="Settings">
          {sel ? (
            <div className="panel-head">
              <button className="icon-btn" title="Document settings" aria-label="Back to document settings" onClick={() => setSel(null)}>
                <Icon name="back" size="sm" />
              </button>
              <span className="grow ellipsis">{sel.kind === "cover" ? "Cover" : selectedBlock ? blockTitle(selectedBlock, tree, options, sheetList) : "Page"}</span>
            </div>
          ) : (
            <div className="panel-head">Document</div>
          )}
          {sel?.kind === "cover" && <CoverSettings doc={doc} update={update} canEdit={canEdit} proposalId={proposalId} images={images} setImages={setImages} />}
          {selectedBlock && (
            <BlockSettings
              block={selectedBlock}
              tree={tree}
              options={options}
              sheetList={sheetList}
              blocks={doc.blocks}
              addAfter={(kind, optionId) => addAfter(selectedBlock.id, kind, optionId)}
              inTotal={doc.inTotal}
              accepted={baseline?.snapshot.groups.map((g) => g.optionId)}
              setInTotal={(roomId, ids) => update((d) => ({ ...d, inTotal: { ...d.inTotal, [roomId]: ids } }))}
              discount={doc.discount}
              sums={sums}
              tiers={tiers}
              budgetTiers={doc.budgetTiers}
              choice={choice}
              openChoice={() => setChoiceOpen(true)}
              setBudgetTiers={(budgetTiers) => update((d) => ({ ...d, budgetTiers }))}
              pricing={tree.resolvedPricing}
              setDiscount={(discount) => update((d) => ({ ...d, discount }))}
              canEdit={canEdit}
              patch={(p) => patchBlock(selectedBlock.id, p)}
              remove={() => removeBlock(selectedBlock.id)}
              duplicate={() => duplicateBlock(selectedBlock.id)}
              proposalId={proposalId}
              images={images}
              setImages={setImages}
            />
          )}
          {!sel && (
            <DocSettings doc={doc} company={proposal?.company} logo={proposal?.logoUrl} update={update} canEdit={canEdit} pages={render.pages.length} missing={missing} onAdd={(e) => setAddAt({ x: e.left, y: e.bottom })} />
          )}
        </aside>}
      </div>

      {addAt && <ContextMenu at={addAt} label="Add a page" items={addItems} onClose={() => setAddAt(null)} />}
      {menu && (
        <ContextMenu
          at={menu.at}
          label="Page"
          onClose={() => setMenu(null)}
          items={[
            { label: "Move up", hint: "⌘↑", onSelect: () => nudge(menu.id, -1) },
            { label: "Move down", hint: "⌘↓", onSelect: () => nudge(menu.id, 1) },
            { label: "Duplicate", onSelect: () => duplicateBlock(menu.id) },
            "separator",
            { label: "Add a page after", items: addItems },
            "separator",
            { label: "Remove from proposal", hint: "⌫", danger: true, onSelect: () => removeBlock(menu.id) },
          ]}
        />
      )}
    </div>
  );
}

/** The header; before the proposal has loaded (no `file`), a plain bar with its name. */
function Topbar({ name, file, rightW = null, children }: { name: string; file?: ReactNode; rightW?: number | null; children?: ReactNode }) {
  useTabTitle(file ? name : null);
  return (
    <EditorHeader panes={file ? { left: true, right: rightW } : undefined} left={file ?? <span>{name}</span>} right={children} />
  );
}

/** The name a part goes by in the editor. */
function blockTitle(b: ProposalBlock, tree: ProjectTree, options: Record<string, Option>, sheets: BomSheetSummary[]): string {
  if (b.kind === "text") return b.title || "Text page";
  if (b.kind === "sketch") return `Sketch · ${tree.rooms.find((r) => r.id === b.roomId)?.name ?? "missing room"}`;
  if (b.kind === "bomSheet") return `${PROPOSAL_BLOCK_LABEL[b.kind]} · ${sheets.find((sh) => sh.id === b.sheetId)?.name ?? "missing BOM"}`;
  if (b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks") {
    const room = tree.rooms.find((r) => r.options.some((o) => o.id === b.optionId));
    const o = room?.options.find((x) => x.id === b.optionId) ?? options[b.optionId];
    return `${PROPOSAL_BLOCK_LABEL[b.kind]} · ${room ? `${room.name} · ` : ""}${(b.kind === "bom" && b.bomId && options[b.optionId]?.design.moreBoms?.find((x) => x.id === b.bomId)?.name) || (o?.name ?? "missing flowmap")}`;
  }
  return PROPOSAL_BLOCK_LABEL[b.kind];
}

// ── Page list ────────────────────────────────────────────────────────────

interface PageGroup {
  blockId: string | null;
  kind: DrawnPage["kind"];
  /** 0-based index of its first page. */
  start: number;
  pages: DrawnPage[];
}

/** Consecutive pages of one part go together: dragging any of them moves the part. */
function groupPages(pages: DrawnPage[]): PageGroup[] {
  const out: PageGroup[] = [];
  pages.forEach((p, i) => {
    const last = out[out.length - 1];
    if (last && p.blockId && last.blockId === p.blockId) last.pages.push(p);
    else out.push({ blockId: p.blockId, kind: p.kind, start: i, pages: [p] });
  });
  return out;
}

function PageList({
  groups,
  head,
  pxW,
  pxH,
  thumbW,
  sel,
  canEdit,
  onPick,
  warn,
  onMove,
  onMenu,
}: {
  groups: PageGroup[];
  head: string;
  pxW: number;
  pxH: number;
  thumbW: number;
  sel: Selection;
  canEdit: boolean;
  onPick: (s: Selection, page?: number) => void;
  /** Parts to flag in the list (a BOM page whose flowmap has no BOM). */
  warn: Set<string>;
  onMove: (id: string, beforeId: string | null) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string | null; after: boolean } | null>(null);
  const blockGroups = groups.filter((g) => g.blockId);
  const over = (e: DragEvent, g: PageGroup) => {
    if (!drag || !g.blockId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    setDrop({ id: g.blockId, after: e.clientY > r.top + r.height / 2 });
  };
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    if (drag && drop?.id) {
      // "After" a part means before the next part.
      const i = blockGroups.findIndex((g) => g.blockId === drop.id);
      const before = drop.after ? (blockGroups.slice(i + 1).find((g) => g.blockId !== drop.id)?.blockId ?? null) : drop.id;
      if (before !== drag) onMove(drag, before);
    }
    setDrag(null);
    setDrop(null);
  };
  return (
    <div className="pp-list" onDragOver={(e) => drag && e.preventDefault()} onDrop={dropped}>
      {groups.map((g, gi) => {
        const on = g.kind === "cover" ? sel?.kind === "cover" : !!g.blockId && sel?.kind === "block" && sel.id === g.blockId;
        const target = drop && drop.id === g.blockId && drag !== g.blockId ? (drop.after ? " drop-after" : " drop-before") : "";
        return (
          <div
            key={`${g.blockId ?? g.kind}-${gi}`}
            className={`pp-group${on ? " on" : ""}${drag && drag === g.blockId ? " dragging" : ""}${target}${g.kind === "blank" ? " blank" : ""}`}
            draggable={canEdit && !!g.blockId}
            onDragStart={(e) => {
              if (!g.blockId) return;
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", g.blockId);
              setDrag(g.blockId);
            }}
            onDragEnd={() => (setDrag(null), setDrop(null))}
            onDragOver={(e) => over(e, g)}
            onContextMenu={(e) => {
              if (!g.blockId) return;
              e.preventDefault();
              onPick({ kind: "block", id: g.blockId });
              onMenu(g.blockId, { x: e.clientX, y: e.clientY });
            }}
          >
            {g.pages.map((p, pi) => (
              <button
                key={pi}
                type="button"
                className="pp-thumb-btn"
                title={g.blockId && canEdit ? `${p.label}. Drag to move, right-click for more.` : p.label}
                onClick={() => onPick(g.kind === "cover" ? { kind: "cover" } : g.blockId ? { kind: "block", id: g.blockId } : null, g.start + pi)}
              >
                <Thumb head={head} html={p.html} pxW={pxW} pxH={pxH} width={thumbW} />
                <span className="pp-thumb-label">
                  <span className="mono">{g.start + pi + 1}</span>
                  <span className="ellipsis">{g.kind === "blank" ? "Blank" : p.label}</span>
                  {g.blockId && warn.has(g.blockId) && (
                    <span className="pp-thumb-warn" title="This flowmap has no BOM. Create its BOM on the flowmap, or take this page out.">
                      <Icon name="alert" size="sm" />
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** One page, drawn small. Unchanged pages keep their frame, so only edited pages redraw. */
function Thumb({ head, html, pxW, pxH, width }: { head: string; html: string; pxW: number; pxH: number; width: number }) {
  const scale = width / pxW;
  const src = useMemo(() => `<!DOCTYPE html><html><head>${head}</head><body>${html}</body></html>`, [head, html]);
  return (
    <span className="pp-thumb" style={{ width, height: Math.round(pxH * scale) }}>
      <iframe srcDoc={src} title="" tabIndex={-1} aria-hidden="true" loading="lazy" style={{ width: pxW, height: pxH, transform: `scale(${scale})` }} />
    </span>
  );
}

// ── Preview ──────────────────────────────────────────────────────────────

interface PreviewHandle {
  scrollTo(page: number): void;
}

/** The pages as they print, on a desk, fitted to the width. Edits redraw in place, keeping the scroll. */
const Preview = function Preview({
  ref,
  head,
  pages,
  pxW,
  sel,
  onPick,
  headRoom,
}: {
  ref: React.Ref<PreviewHandle>;
  head: string;
  pages: DrawnPage[];
  pxW: number;
  sel: Selection;
  onPick: (blockId: string | null, kind: DrawnPage["kind"]) => void;
  /** Start the pages below the header's controls, which float over them when there is no settings pane. */
  headRoom: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [width, setWidth] = useState(0);
  const picked = useRef(onPick);
  picked.current = onPick;
  const desk = `${DESK_CSS}.page{cursor:default;}.page.sel{outline:${print.rule * 2}pt solid ${palette.print.ink};}`;

  useEffect(() => {
    const el = frame.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    d.head.innerHTML = `${head}<style>${desk}</style>`;
  }, [head, ready, desk]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    d.body.innerHTML = pages.map((p) => p.html).join("");
  }, [pages, ready]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d) return;
    const id = sel?.kind === "block" ? sel.id : null;
    d.querySelectorAll(".page").forEach((el, i) => el.classList.toggle("sel", sel?.kind === "cover" ? i === 0 : !!id && (el as HTMLElement).dataset.block === id));
  }, [sel, pages, ready]);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!ready || !d || !width) return;
    // Fit the page to the width, leaving a margin either side; never bigger than life size.
    const zoom = Math.min(1, (width - 64) / pxW);
    d.documentElement.style.zoom = String(zoom);
    d.body.style.paddingTop = headRoom ? `${HEAD_ROOM / zoom}px` : "";
  }, [width, pxW, ready, headRoom]);
  useEffect(() => {
    const h: PreviewHandle = {
      scrollTo(page) {
        const d = frame.current?.contentDocument;
        d?.querySelectorAll(".page")[page]?.scrollIntoView({ block: "start", behavior: "smooth" });
      },
    };
    if (typeof ref === "function") ref(h);
    else if (ref) (ref as React.RefObject<PreviewHandle | null>).current = h;
  }, [ref]);

  return (
    <iframe
      ref={frame}
      className="pp-preview"
      title="Proposal preview"
      srcDoc="<!DOCTYPE html><html><head></head><body></body></html>"
      onLoad={() => {
        const d = frame.current?.contentDocument;
        d?.addEventListener("click", (e) => {
          const page = (e.target as HTMLElement).closest(".page") as HTMLElement | null;
          if (!page) return;
          const i = [...d.querySelectorAll(".page")].indexOf(page);
          picked.current(page.dataset.block ?? null, i === 0 ? "cover" : page.dataset.block ? "text" : "blank");
        });
        setReady(true);
      }}
    />
  );
};

// ── Settings ─────────────────────────────────────────────────────────────

function DocSettings({
  doc,
  company,
  logo,
  update,
  canEdit,
  pages,
  missing,
  onAdd,
}: {
  doc: ProposalDoc;
  /** The team's company details. */
  company?: Proposal["company"];
  logo?: string | null;
  update: (f: (d: ProposalDoc) => ProposalDoc) => void;
  canEdit: boolean;
  pages: number;
  missing: number;
  onAdd: (r: DOMRect) => void;
}) {
  const set = (patch: Partial<ProposalDoc>) => update((d) => ({ ...d, ...patch }));
  return (
    <>
      <div className="section">
        <h3>Page</h3>
        <Field label="Size">
          <Select value={doc.paper} disabled={!canEdit} onChange={(e) => set({ paper: e.target.value as PaperSize })}>
            {PAPER_SIZE_IDS.map((p) => (
              <option key={p} value={p}>
                {PAPER_SIZES[p].label} · {fmtMm(PAPER_SIZES[p].widthMm)} × {fmtMm(PAPER_SIZES[p].heightMm)} mm
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Orientation">
          <div className="seg" role="radiogroup" aria-label="Orientation">
            {(["landscape", "portrait"] as const).map((o) => (
              <button key={o} type="button" role="radio" aria-checked={doc.orientation === o} className={doc.orientation === o ? "on" : ""} disabled={!canEdit} onClick={() => set({ orientation: o })}>
                {o === "landscape" ? "Landscape" : "Portrait"}
              </button>
            ))}
          </div>
        </Field>
        <p className="faint">
          {pages} {pages === 1 ? "page" : "pages"}
        </p>
      </div>
      {company && <CompanyPanel {...company} logo={logo} />}
      <div className="section">
        <h3>Header</h3>
        <PageHeaderFields value={doc.header ?? DEFAULT_PAGE_HEADER} canEdit={canEdit} onChange={(header) => set({ header })} />
      </div>
      <div className="section">
        <h3>Footer</h3>
        <PageFooterFields value={doc.footer ?? DEFAULT_PAGE_FOOTER} website={company?.details.website} canEdit={canEdit} onChange={(footer) => set({ footer })} />
        <p className="faint pp-note">
          The header and footer are the same on every page; the cover has no footer or page number.
        </p>
      </div>
      <div className="section">
        <h3>Printing</h3>
        <label className="check-label" title="A blank page after the cover, and blank pages at the end so the page count is a multiple of four">
          <input type="checkbox" checked={doc.booklet} disabled={!canEdit} onChange={(e) => set({ booklet: e.target.checked })} />
          Print as a booklet
        </label>
        {doc.booklet && (
          <>
            <label className="check-label" title="Adds a blank page before any part that would start on a left-hand page">
              <input type="checkbox" checked={doc.sectionsOnRight} disabled={!canEdit} onChange={(e) => set({ sectionsOnRight: e.target.checked })} />
              Start each part on a right-hand page
            </label>
            <p className="faint pp-note">
              {doc.orientation === "portrait"
                ? `Print as booklet puts two pages on each ${bookletSheet(doc.paper)} sheet in folding order. Print double-sided, flipping on the short edge, then fold and staple.`
                : "Print as booklet puts two pages side by side on each sheet in folding order. Landscape booklets need wide paper; portrait pages fold onto standard sheets."}
            </p>
          </>
        )}
      </div>
      <div className="section">
        <h3>Acceptance</h3>
        <Field label="Valid until">
          <input
            className="input"
            type="date"
            value={doc.validUntil ?? ""}
            disabled={!canEdit}
            onChange={(e) => set({ validUntil: e.target.value || undefined })}
            aria-label="Valid until"
          />
        </Field>
        <p className="faint pp-note">{doc.validUntil ? "After this day your client can read the proposal but not accept it." : "No date: your client can accept it at any time."}</p>
        <div className="field stacked pp-terms">
          <span className="text-label">Terms</span>
          <RichTextEditor value={doc.terms ?? EMPTY_TEXT} readOnly={!canEdit} onChange={(terms) => set({ terms })} imageUrl={() => undefined} />
        </div>
        <p className="faint pp-note">Printed on the acceptance page, and shown to your client before they sign. Left empty, a short default line is printed.</p>
      </div>
      {canEdit && (
        <div className="section">
          <h3>Pages</h3>
          <p className="faint pp-note">Drag pages in the list to reorder them. Click a page to change it.</p>
          <button className="btn" onClick={(e) => onAdd(e.currentTarget.getBoundingClientRect())}>
            <Icon name="plus" size="sm" /> Add a page
          </button>
          {missing > 0 && (
            <p className="tone-warning pp-note">
              {missing} {missing === 1 ? "part shows a sketch or flowmap" : "parts show sketches or flowmaps"} that are no longer in the project, so {missing === 1 ? "it's" : "they're"} left out.
            </p>
          )}
        </div>
      )}
    </>
  );
}

const fmtMm = (n: number) => String(Math.round(n * 10) / 10);
/** The paper two portrait pages fit on side by side. */
const bookletSheet = (paper: PaperSize) => ({ A5: "A4", A4: "A3", A3: "A2", Letter: "Tabloid", Legal: "8.5 × 28 in", Tabloid: "17 × 22 in" })[paper];

/** Upload a picture for a proposal; returns its storage key and keeps a link to show it. */
async function uploadProposalImage(proposalId: string, file: File, setImages: (f: (m: Record<string, string>) => Record<string, string>) => void): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Pick a PNG, JPG or WebP picture.");
  const form = await api.proposalImageUpload(proposalId, file.type);
  if (file.size > form.maxBytes) throw new Error(`Pictures can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB. Try a smaller one.`);
  const data = new FormData();
  for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
  data.append("file", file);
  const res = await fetch(form.url, { method: "POST", body: data });
  if (!res.ok) throw new Error("The upload failed. Try again.");
  const local = await new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(file);
  });
  // A data link prints without waiting on the network; the saved proposal gets a signed one next time.
  setImages((m) => ({ ...m, [form.key]: local }));
  return form.key;
}

type GalleryStyle = "photo" | "sketch" | "abstract";
const GALLERY_STYLES: readonly GalleryStyle[] = ["photo", "sketch", "abstract"];
/** The gallery's kinds of picture, and which built-in pictures come in each. */
const GALLERY: Record<GalleryStyle, { label: string; ids: readonly string[] }> = {
  photo: { label: "Photo", ids: COVER_PHOTOS },
  sketch: { label: "Sketch", ids: COVER_SKETCHES },
  abstract: { label: "Abstract", ids: COVER_ABSTRACTS },
};
const galleryStyleOf = (p: { preset: CoverPresetId; presetStyle: "photo" | "sketch" }): GalleryStyle =>
  GALLERY.abstract.ids.includes(p.preset) ? "abstract" : coverPicture(p.preset, p.presetStyle).endsWith("-sketch") ? "sketch" : "photo";

/** A picture picked for the cover or behind a text page: a built-in one or an uploaded image. */
type Picture = PageBackground;

/**
 * The one picture picker of a proposal, for its cover and its text pages: upload
 * an image, take one already uploaded to this proposal, or pick from the gallery.
 */
function PicturePicker({
  id,
  label,
  value,
  onPick,
  canEdit,
  proposalId,
  images,
  setImages,
  uploadNote,
  galleryNote,
}: {
  /** Tells the pickers of different pages apart in element ids. */
  id: string;
  /** What the picture is for, e.g. "Cover image". */
  label: string;
  value: Picture | null;
  onPick: (p: Picture | null) => void;
  canEdit: boolean;
  proposalId: string;
  images: Record<string, string>;
  setImages: (f: (m: Record<string, string>) => Record<string, string>) => void;
  /** Said on the Upload tab until an image is used, and above the gallery. */
  uploadNote: string;
  galleryNote: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const preset = value && "preset" in value ? value : null;
  const imageKey = value && "imageKey" in value ? value.imageKey : null;
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      onPick({ imageKey: await uploadProposalImage(proposalId, f, setImages) });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't upload the picture.");
    } finally {
      setUploading(false);
    }
  };
  // Everything uploaded to this proposal, for any page.
  const uploads = Object.keys(images).filter((k) => k.startsWith("proposals/") && images[k]);
  // Opens on the tab, and the gallery style, the current picture came from.
  const [tab, setTab] = useState<"upload" | "gallery">(preset ? "gallery" : "upload");
  const [style, setStyle] = useState<GalleryStyle>(preset ? galleryStyleOf(preset) : "photo");
  // Switching the style also switches the picture, when it has that version.
  const pickStyle = (s: GalleryStyle) => {
    setStyle(s);
    if (s !== "abstract" && canEdit && preset && GALLERY[s].ids.includes(preset.preset)) onPick({ preset: preset.preset, presetStyle: s });
  };
  const presetStyle = style === "sketch" ? "sketch" : "photo";
  const removeButton = canEdit && (
    <button className="btn ghost" onClick={() => onPick(null)}>
      Remove
    </button>
  );
  return (
    <>
      <div className="seg pp-cover-tabs" role="tablist" aria-label={`${label} source`}>
        {(["upload", "gallery"] as const).map((t) => (
          <button key={t} type="button" role="tab" id={`${id}-tab-${t}`} aria-selected={tab === t} aria-controls={`${id}-panel-${t}`} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "upload" ? "Upload" : "From gallery"}
          </button>
        ))}
      </div>
      {tab === "upload" ? (
        <div className="pp-stack" role="tabpanel" id={`${id}-panel-upload`} aria-labelledby={`${id}-tab-upload`}>
          {!imageKey && <p className="faint pp-note pp-cover-note">{preset ? "This page uses a gallery picture. Upload one of your own to replace it." : uploadNote}</p>}
          {uploads.length > 0 && (
            <div className="pp-presets" role="radiogroup" aria-label="Images uploaded to this proposal">
              {uploads.map((k, i) => (
                <button key={k} type="button" role="radio" aria-checked={imageKey === k} aria-label={`Uploaded image ${i + 1}`} className={imageKey === k ? "pp-preset on" : "pp-preset"} disabled={!canEdit} onClick={() => onPick({ imageKey: k })}>
                  <img src={images[k]} alt="" />
                </button>
              ))}
            </div>
          )}
          {canEdit && (
            <div className="row">
              <button className="btn" disabled={uploading} onClick={() => file.current?.click()}>
                <Icon name="plan" size="sm" /> {uploading ? "Uploading…" : "Upload image"}
              </button>
              {imageKey && removeButton}
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void upload(e.target.files?.[0]), (e.target.value = ""))} />
            </div>
          )}
        </div>
      ) : (
        <div className="pp-stack" role="tabpanel" id={`${id}-panel-gallery`} aria-labelledby={`${id}-tab-gallery`}>
          <p className="faint pp-note">{galleryNote}</p>
          <Field label="Style">
            <div className="seg" role="radiogroup" aria-label="Gallery picture style">
              {GALLERY_STYLES.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={style === s} className={style === s ? "on" : ""} onClick={() => pickStyle(s)}>
                  {GALLERY[s].label}
                </button>
              ))}
            </div>
          </Field>
          <div className="pp-presets" role="radiogroup" aria-label="Gallery pictures">
            {COVER_PRESETS.filter((p) => GALLERY[style].ids.includes(p.id)).map((p) => {
              const on = preset?.preset === p.id && galleryStyleOf(preset) === style;
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} className={on ? "pp-preset on" : "pp-preset"} title={p.covers} disabled={!canEdit} onClick={() => onPick({ preset: p.id, presetStyle })}>
                  <img src={PRESET_IMAGES[`preset:${coverPicture(p.id, presetStyle)}`]} alt="" loading="lazy" />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
          {preset && removeButton && <div className="row">{removeButton}</div>}
        </div>
      )}
    </>
  );
}

/** A text page's background: blank, or a picture from the same picker as the cover. */
function PageBackgroundSettings({ value, onChange, ...picker }: { value: PageBackground | undefined; onChange: (v: PageBackground | undefined) => void } & Pick<Parameters<typeof PicturePicker>[0], "canEdit" | "proposalId" | "images" | "setImages">) {
  // "Image" opens the picker; the page stays blank until a picture is picked.
  const [open, setOpen] = useState(!!value);
  const image = open || !!value;
  return (
    <div className="section pp-stack">
      <h3>Background</h3>
      <div className="seg pp-cover-tabs" role="radiogroup" aria-label="Page background">
        <button type="button" role="radio" aria-checked={!image} className={image ? "" : "on"} disabled={!picker.canEdit} onClick={() => (setOpen(false), onChange(undefined))}>
          Blank
        </button>
        <button type="button" role="radio" aria-checked={image} className={image ? "on" : ""} disabled={!picker.canEdit} onClick={() => setOpen(true)}>
          Image
        </button>
      </div>
      {image && (
        <PicturePicker
          {...picker}
          id="pp-page-bg"
          label="Background image"
          value={value ?? null}
          onPick={(p) => onChange(p ?? undefined)}
          uploadNote="Upload an image to show softly behind this page."
          galleryNote="Pick one to show softly behind the text."
        />
      )}
    </div>
  );
}

function CoverSettings({
  doc,
  update,
  canEdit,
  proposalId,
  images,
  setImages,
}: {
  doc: ProposalDoc;
  update: (f: (d: ProposalDoc) => ProposalDoc) => void;
  canEdit: boolean;
  proposalId: string;
  images: Record<string, string>;
  setImages: (f: (m: Record<string, string>) => Record<string, string>) => void;
}) {
  const set = (patch: Partial<ProposalDoc["cover"]>) => update((d) => ({ ...d, cover: { ...d.cover, ...patch } }));
  const { imageKey, preset, presetStyle } = doc.cover;
  const picture: Picture | null = imageKey ? { imageKey } : preset ? { preset, presetStyle } : null;
  const pick = (p: Picture | null) => {
    if (!p) set({ imageKey: null, preset: null });
    else if ("imageKey" in p) set({ imageKey: p.imageKey, preset: null });
    // A newly picked gallery picture fills the page; switching its style keeps the layout.
    else set({ ...p, imageKey: null, ...(p.preset === preset && !imageKey ? {} : { imageFit: "full" }) });
  };
  return (
    <>
      <div className="section">
        <h3>Cover text</h3>
        <div className="field stacked">
          <label htmlFor="pp-cover-title">Title</label>
          <input id="pp-cover-title" className="input" value={doc.cover.title} placeholder="The project's name" disabled={!canEdit} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="field stacked">
          <label htmlFor="pp-cover-sub">Line above the title</label>
          <input id="pp-cover-sub" className="input" value={doc.cover.subtitle} placeholder="Proposal for the client" disabled={!canEdit} onChange={(e) => set({ subtitle: e.target.value })} />
        </div>
      </div>
      <div className="section pp-stack">
        <h3>Template</h3>
        <div className="pp-templates" role="radiogroup" aria-label="Cover template">
          {(["classic", "split"] as const).map((t) => {
            const on = doc.cover.template === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={on} className={on ? "pp-template on" : "pp-template"} disabled={!canEdit} onClick={() => set({ template: t })}>
                <span className={`pp-template-art ${t}`} aria-hidden="true">
                  <i className="img" />
                  <i className="title" />
                  <i className="meta" />
                </span>
                <span>{t === "classic" ? "Full width" : "Split"}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="section pp-stack">
        <h3>Cover image</h3>
        <PicturePicker
          id="pp-cover"
          label="Cover image"
          value={picture}
          onPick={pick}
          canEdit={canEdit}
          proposalId={proposalId}
          images={images}
          setImages={setImages}
          uploadNote="Without an image, the cover shows the first sketch in the proposal."
          galleryNote="Pick one to fill the cover. Your title sits on top."
        />
        {picture && doc.cover.template === "classic" && (
          <Field label="Layout">
            <div className="seg" role="radiogroup" aria-label="Cover layout">
              {(["framed", "full"] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={doc.cover.imageFit === f} className={doc.cover.imageFit === f ? "on" : ""} disabled={!canEdit} onClick={() => set({ imageFit: f })}>
                  {f === "framed" ? "Framed" : "Full page"}
                </button>
              ))}
            </div>
          </Field>
        )}
      </div>
    </>
  );
}

function BlockSettings({
  block,
  tree,
  options,
  sheetList,
  blocks,
  addAfter,
  inTotal,
  accepted,
  setInTotal,
  discount,
  sums,
  pricing,
  setDiscount,
  tiers,
  budgetTiers,
  choice,
  openChoice,
  setBudgetTiers,
  canEdit,
  patch,
  remove,
  duplicate,
  proposalId,
  images,
  setImages,
}: {
  block: ProposalBlock;
  tree: ProjectTree;
  options: Record<string, Option>;
  sheetList: BomSheetSummary[];
  blocks: ProposalBlock[];
  /** Add one of the flowmap's other pages after this part. */
  addAfter: (kind: "flowmap" | "cables" | "racks", optionId: string) => void;
  /** Flowmaps that count in the total, by room; and the ones the client last accepted. */
  inTotal: ProposalDoc["inTotal"];
  accepted?: string[];
  setInTotal: (roomId: string, optionIds: string[]) => void;
  /** The proposal's discount, and its totals with the team's margin (Investment page). */
  discount: ProposalDoc["discount"];
  sums: ProposalSums | null;
  pricing?: Pricing;
  setDiscount: (d: ProposalDoc["discount"]) => void;
  /** The budget tiers of what's in the total; null without alternatives. */
  tiers: ProposalTier[] | null;
  budgetTiers: ProposalDoc["budgetTiers"];
  choice: ProposalChoice | null;
  openChoice: () => void;
  setBudgetTiers: (v: ProposalDoc["budgetTiers"]) => void;
  canEdit: boolean;
  patch: (p: Partial<ProposalBlock>) => void;
  remove: () => void;
  duplicate: () => void;
  proposalId: string;
  images: Record<string, string>;
  setImages: (f: (m: Record<string, string>) => Record<string, string>) => void;
}) {
  const about: Partial<Record<ProposalBlock["kind"], string>> = {
    contents: "The rooms, flowmaps, devices and cable runs in the proposal, then every part with its page number. It updates as pages move.",
    summary: "The project's description, client and site, counts, and the indicative total of every BOM in the proposal.",
    investment: "The total of each BOM in the proposal (flowmap BOMs and BOM sheets), and the overall total with taxes. An alternative for the same room is listed but left out of the total.",
    bomSheet: "Lists the BOM sheet's lines as they are now, by section, priced in the project's currency. Its total goes into the Investment page.",
    cables: "Every cable run on the flowmap: its cable ID, both ends with their ports and where they are, the signal, the cable and its length.",
    racks: "The flowmap's racks as front elevations, unit 1 at the bottom, with each device in the units it fills.",
    acceptance: "Signature and date lines for the client and for your team, with the terms and the valid-until date from the document settings. When your client signs by the client link, their signature goes here.",
    changeOrder: "What changed in price since the client accepted: lines added, removed or changed, and the new total against the accepted one. Your client accepts it by the client link like the proposal.",
    blank: "An empty page with no header and no line in the contents, for notes by hand or to start the next part on a fresh page.",
  };
  const shownFlowmap = block.kind === "bom" ? options[block.optionId] : undefined;
  const boms = shownFlowmap ? linkedBoms(shownFlowmap.design) : [];
  return (
    <>
      {block.kind === "text" && (
        <div className="section pp-text-section">
          <div className="field stacked">
            <label htmlFor="pp-text-title">Page title</label>
            <input id="pp-text-title" className="input" value={block.title} disabled={!canEdit} onChange={(e) => patch({ title: e.target.value })} />
          </div>
          <RichTextEditor
            value={block.body}
            readOnly={!canEdit}
            onChange={(body) => patch({ body })}
            uploadImage={canEdit ? (f) => uploadProposalImage(proposalId, f, setImages) : undefined}
            imageUrl={(k) => images[k]}
          />
        </div>
      )}
      {block.kind === "text" && (
        <PageBackgroundSettings key={block.id} value={block.background} canEdit={canEdit} onChange={(background) => patch({ background })} proposalId={proposalId} images={images} setImages={setImages} />
      )}
      {block.kind === "sketch" && (
        <div className="section">
          <Field label="Room">
            <Select value={block.roomId} disabled={!canEdit} onChange={(e) => patch({ roomId: e.target.value })}>
              {!tree.rooms.some((r) => r.id === block.roomId) && <option value={block.roomId}>Missing room</option>}
              {tree.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <p className="faint pp-note">Shows the room's sketch as it is now, with its legend and notes.</p>
        </div>
      )}
      {block.kind === "bomSheet" && (
        <div className="section">
          <Field label="BOM sheet">
            <Select value={block.sheetId} disabled={!canEdit} onChange={(e) => patch({ sheetId: e.target.value })}>
              {!sheetList.some((sh) => sh.id === block.sheetId) && <option value={block.sheetId}>Missing BOM</option>}
              {sheetList.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {sh.name}
                </option>
              ))}
            </Select>
          </Field>
          <p className="faint pp-note">
            <a {...linkProps(`/boms/${block.sheetId}`)}>Open the BOM sheet</a>
          </p>
        </div>
      )}
      {(block.kind === "flowmap" || block.kind === "bom" || block.kind === "cables" || block.kind === "racks") && (
        <div className="section">
          <Field label="Flowmap">
            <Select value={block.optionId} disabled={!canEdit} onChange={(e) => patch({ optionId: e.target.value, ...(block.kind === "bom" ? { bomId: undefined } : {}) })}>
              {!tree.rooms.some((r) => r.options.some((o) => o.id === block.optionId)) && <option value={block.optionId}>Missing flowmap</option>}
              {tree.rooms.map((r) => (
                <optgroup key={r.id} label={r.name}>
                  {r.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · {STATUS_LABEL[o.status]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          {block.kind === "bom" && boms.length > 1 && (
            <Field label="BOM">
              <Select value={block.bomId ?? ""} disabled={!canEdit} onChange={(e) => patch({ bomId: e.target.value || undefined })}>
                {!boms.some((b) => b.id === block.bomId) && <option value={block.bomId ?? ""}>Missing BOM</option>}
                {boms.map((b) => (
                  <option key={b.id ?? ""} value={b.id ?? ""}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {block.kind === "flowmap" && <p className="faint pp-note">Shows the signal flow drawing as the flowmap is now.</p>}
          {block.kind === "bom" &&
            (options[block.optionId] && !bomView(options[block.optionId]!.design, block.bomId).bom ? (
              <div className="pp-warn" role="status">
                <Icon name="alert" size="sm" />
                <span>
                  {boms.length ? (
                    "That BOM was deleted. The table is worked out from the flowmap. Choose another BOM above."
                  ) : (
                    <>
                      This flowmap has no BOM yet. The table is worked out from the flowmap. <a {...linkProps(`/options/${block.optionId}/bom`)}>Create a BOM</a> to edit it.
                    </>
                  )}
                </span>
              </div>
            ) : (
              <p className="faint pp-note">Lists the flowmap's bill of materials as it is now, priced in the project's currency.</p>
            ))}
        </div>
      )}
      {block.kind === "bom" && boms.length > 0 && (
        <div className="section pp-stack">
          <h3>From this flowmap</h3>
          <p className="faint pp-note">Its BOM is linked to the flowmap, so its other pages can go in too.</p>
          {(
            [
              ["flowmap", "Signal flow drawing", "flow"],
              ["racks", "Rack layout", "rack"],
              ["cables", "Cable schedule", "plugs"],
            ] as const
          ).map(([kind, label, icon]) => {
            const there = blocks.some((b) => b.kind === kind && b.optionId === block.optionId);
            return (
              <button key={kind} type="button" className="btn" disabled={!canEdit && !there} onClick={() => addAfter(kind, block.optionId)} title={there ? "Already in the proposal: go to it" : "Add it after this page"}>
                <Icon name={icon} size="sm" /> {there ? `${label} (in the proposal)` : `Add ${label.toLowerCase()}`}
              </button>
            );
          })}
        </div>
      )}
      {(block.kind === "sketch" || block.kind === "flowmap") && (
        <div className="section pp-stack">
          <h3>Show on page</h3>
          {(
            [
              ["kind", block.kind === "sketch" ? "Sketch line under the room's name" : "Flowmap line under the room's name"],
              ...(block.kind === "flowmap" ? ([["details", "Racks and counts"]] as const) : []),
              ["legend", block.kind === "sketch" ? "Legend" : "Legend, with the cables in each bundle"],
              ["note", "Page note"],
            ] as const
          ).map(([item, label]) => {
            const shown = !block.hide?.includes(item);
            return (
              <label key={item} className="check-label">
                <input
                  type="checkbox"
                  checked={shown}
                  disabled={!canEdit}
                  onChange={(e) => {
                    const rest = (block.hide ?? []).filter((h) => h !== item);
                    patch({ hide: e.target.checked ? rest : [...rest, item] });
                  }}
                />
                {label}
              </label>
            );
          })}
        </div>
      )}
      {(block.kind === "sketch" || block.kind === "flowmap") && !block.hide?.includes("note") && (
        <div className="section">
          <div className="field stacked">
            <label htmlFor="pp-page-note">Page note</label>
            <textarea
              id="pp-page-note"
              className="textarea"
              value={block.note ?? ""}
              maxLength={2000}
              placeholder={block.kind === "sketch" ? "The room's description, or a line saying the sketch isn't to scale" : "How to read the drawing"}
              disabled={!canEdit}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </div>
        </div>
      )}
      {block.kind === "investment" && <TotalPicks tree={tree} blocks={blocks} inTotal={inTotal} accepted={accepted} canEdit={canEdit} setInTotal={setInTotal} />}
      {block.kind === "investment" && <DiscountSettings discount={discount} sums={sums} pricing={pricing} canEdit={canEdit} onChange={setDiscount} />}
      {block.kind === "investment" && <BudgetTierSettings value={budgetTiers} tiers={tiers} pricing={pricing} canEdit={canEdit} choice={choice} onChoice={openChoice} onChange={setBudgetTiers} />}
      {about[block.kind] && (
        <div className="section">
          <p className="faint pp-note">{about[block.kind]}</p>
        </div>
      )}
      {canEdit && (
        <div className="section row">
          <button className="btn" onClick={duplicate}>
            <Icon name="copy" size="sm" /> Duplicate
          </button>
          <button className="btn ghost danger" onClick={remove} title="Takes this part out of the proposal. Nothing in the project changes.">
            <Icon name="trash" size="sm" /> Remove
          </button>
        </div>
      )}
    </>
  );
}

/** For each room with more than one flowmap in the proposal: which count in the total. The others print as alternatives. */
function TotalPicks({
  tree,
  blocks,
  inTotal,
  accepted,
  canEdit,
  setInTotal,
}: {
  tree: ProjectTree;
  blocks: ProposalBlock[];
  inTotal: ProposalDoc["inTotal"];
  accepted?: string[];
  canEdit: boolean;
  setInTotal: (roomId: string, optionIds: string[]) => void;
}) {
  // In the proposal's order, as the total picks its default.
  const ids = [...new Set(blocks.flatMap((b) => blockOptionId(b) ?? []))];
  const rooms = tree.rooms
    .map((r) => ({ id: r.id, name: r.name, flowmaps: ids.flatMap((id) => r.options.find((o) => o.id === id) ?? []) }))
    .filter((r) => r.flowmaps.length > 1);
  if (!rooms.length) return null;
  const counted = countedFlowmapIds(
    rooms.flatMap((r) => r.flowmaps.map((f) => ({ id: f.id, roomId: r.id }))),
    inTotal,
    new Set(accepted),
  );
  return (
    <>
      {rooms.map((r) => {
        const on = r.flowmaps.filter((f) => counted.has(f.id)).map((f) => f.id);
        return (
          <div key={r.id} className="section pp-stack">
            <h3>In the total · {r.name}</h3>
            {r.flowmaps.map((f) => (
              <label key={f.id} className="check-label">
                <input
                  type="checkbox"
                  checked={counted.has(f.id)}
                  // One always counts, so the room is never missing from the total.
                  disabled={!canEdit || (on.length === 1 && counted.has(f.id))}
                  onChange={(e) => setInTotal(r.id, e.target.checked ? [...on, f.id] : on.filter((x) => x !== f.id))}
                />
                {f.name}
              </label>
            ))}
            <p className="faint pp-note">Flowmaps left out are listed as alternatives with their own price.</p>
          </div>
        );
      })}
    </>
  );
}
