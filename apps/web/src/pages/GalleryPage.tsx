import { ApiError, type BomSheetSummary, type DrawingPackageSummary, type ItemKind, type ProposalSummary, type MyFiles, type OptionSummary, type ProjectTree, type RoomSummary, type RoomTemplate, linkedBomPath, linkedBomsOf } from "@signal/client";
import { ProjectInvoices } from "../invoice/ProjectInvoices";
import { ROOM_TYPES, formatMoney, roomTypeLabel, toRoomType, type FileKind as SeatFileKind, type RoomType } from "@signal/core";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { api, isPlanLimit, newId } from "../api";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate, openFile, useLocation } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { NewUpdates, useReloadOnReturn, useRemoteUpdates } from "../ui/RemoteUpdates";
import { getSession } from "../session";
import { BrandMark, OrgName } from "../ui/Brand";
import { SelectCard, useCardSelection } from "../ui/SelectCard";
import { useCardMenu, type CardTarget } from "../ui/CardMenu";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { moveToProject } from "../ui/MoveDialog";
import { gap } from "@signal/tokens";
import { toast } from "../ui/Toast";
import { EditableName } from "../ui/EditableName";
import { shareProject } from "../ui/ShareDialog";
import { newProposal } from "../proposal/newProposal";
import { newBomSheet } from "../bom/newBomSheet";
import { deleteDrawings, newDrawings } from "../drawings/actions";
import { PAPER_SIZES, SHEET_SIZES, issuePurposeLabel, type PaperSize, type SheetSize } from "@signal/core";
import { editProjectPricing, pricingText } from "../ui/PricingDialog";
import { HelpMenu } from "../ui/HelpMenu";
import { HistoryArrows } from "../ui/HistoryArrows";
import { Icon, type IconName } from "../ui/Icon";
import { StarButton } from "../ui/StarButton";
import { CardFoot, type FileKind } from "../ui/KindTile";
import { Popover, type Anchor } from "../ui/Popover";
import { TemplateStrip, TemplatesDialog, type TemplatePick } from "../ui/Templates";
import { ago } from "./HomePage";
import { FlowThumb, SurveyThumb } from "../ui/Thumbs";
import { STATUS_LABEL } from "./OptionPage";
import { confirmDialog, promptDialog } from "../ui/Dialog";


const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Sel = { kind: "survey"; roomId: string } | { kind: "option"; roomId: string; optionId: string } | null;

/** A project's rooms with their survey and flowmap options, like the gallery in the designs. */
type ProjectTab = "rooms" | "proposals" | "drawings" | "invoices";
const PROJECT_TABS: { id: ProjectTab; label: string; icon: "folder" | "proposal" | "drawings" | "invoice" }[] = [
  { id: "rooms", label: "Rooms", icon: "folder" },
  { id: "proposals", label: "Proposals", icon: "proposal" },
  { id: "drawings", label: "Drawings", icon: "drawings" },
  { id: "invoices", label: "Invoices", icon: "invoice" },
];

export function GalleryPage({ projectId }: { projectId: string }) {
  const [tree, setTree] = useState<ProjectTree | null>(null);
  /** Viewers read the project; only editors add, rename, copy or trash things. */
  const canEdit = tree?.access?.role !== "view";
  /** A member's seat type (Finance, Survey…) decides which kinds of file they see and edit here. */
  const rights = tree?.access?.rights;
  const sees = (k: SeatFileKind) => !rights || rights[k] !== "none";
  const edits = (k: SeatFileKind) => canEdit && (!rights || rights[k] === "edit");
  useTabTitle(tree?.name);
  const [error, setError] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<string | null>(null);
  // Rooms (sketches, flowmaps, BOMs) · Proposals · Drawings · Invoices, in the address so a link or Back keeps the tab.
  const { query } = useLocation();
  const tab: ProjectTab = (["proposals", "drawings", "invoices"] as const).find((t) => t === query.get("tab")) ?? "rooms";
  const setTab = (t: ProjectTab) => navigate(`/projects/${projectId}${t === "rooms" ? "" : `?tab=${t}`}`, { replace: true });
  const [sel, setSel] = useCardSelection<NonNullable<Sel>>();
  const [busy, setBusy] = useState(false);
  const [proposals, setProposals] = useState<ProposalSummary[]>([]);
  const [proposalMenu, setProposalMenu] = useState<{ at: { x: number; y: number }; p: ProposalSummary } | null>(null);
  const [drawings, setDrawings] = useState<DrawingPackageSummary[]>([]);
  const [drawingsMenu, setDrawingsMenu] = useState<{ at: { x: number; y: number }; d: DrawingPackageSummary } | null>(null);
  const [selProposal, setSelProposal] = useState<string | null>(null);
  const [sheets, setSheets] = useState<BomSheetSummary[]>([]);
  const [sheetMenu, setSheetMenu] = useState<{ at: { x: number; y: number }; b: BomSheetSummary } | null>(null);
  const [linkedMenu, setLinkedMenu] = useState<{ at: { x: number; y: number }; optionId: string; bomId?: string } | null>(null);

  // Something in the project changed elsewhere (Rigg Survey on site, a teammate): offer "New updates · Sync".
  const remote = useRemoteUpdates({ poll: () => api.projectStamp(projectId).then((r) => r.stamp) });
  const loadedId = useRef<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [t, props, bs, dps] = await Promise.all([
        api.project(projectId),
        api.proposals(projectId).catch(() => [] as ProposalSummary[]),
        api.bomSheets(projectId).catch(() => [] as BomSheetSummary[]),
        api.drawingPackages(projectId).catch(() => [] as DrawingPackageSummary[]),
      ]);
      setTree(t);
      setProposals(props);
      setSheets(bs);
      setDrawings(dps);
      setError(null);
      loadedId.current = projectId;
      remote.rebase();
    } catch (e) {
      // A refresh that can't reach the server leaves the page as it was.
      if (loadedId.current === projectId && !(e instanceof ApiError && e.status === 404)) return;
      setError(e instanceof ApiError && e.status === 404 ? (e.message.includes("Recently Deleted") ? e.message : "This project doesn't exist.") : "Couldn't reach the server.");
    }
  }, [projectId, remote.rebase]);
  useEffect(() => {
    void load();
  }, [load]);
  useReloadOnReturn(load);

  // This person's stars on the project and its files.
  const [stars, setStars] = useState<Set<string>>(new Set());
  useEffect(() => {
    api.myFiles().then(
      (f: MyFiles) => setStars(new Set([...f.favorites.map((x) => `${x.kind}:${x.id}`), ...f.starredProjects.map((id) => `project:${id}`)])),
      () => {},
    );
  }, [projectId]);
  const star = (kind: ItemKind, id: string) => ({
    what: kind === "option" ? "flowmap" : kind,
    starred: stars.has(`${kind}:${id}`),
    onChange: (on: boolean) => {
      const apply = (v: boolean) =>
        setStars((cur) => {
          const next = new Set(cur);
          if (v) next.add(`${kind}:${id}`);
          else next.delete(`${kind}:${id}`);
          return next;
        });
      apply(on);
      api.star(kind, id, on).catch(() => apply(!on));
    },
  });

  const rooms = useMemo(() => (tree?.rooms ?? []).filter((r) => !roomFilter || r.id === roomFilter), [tree, roomFilter]);

  const renameRoom = async (room: RoomSummary, name: string) => {
    const setName = (n: string) => setTree((t) => t && { ...t, rooms: t.rooms.map((r) => (r.id === room.id ? { ...r, name: n } : r)) });
    setName(name);
    try {
      await api.renameRoom(room.id, name);
    } catch {
      setName(room.name);
      toast("Couldn't rename the room. Check the connection and try again.");
    }
  };

  const setRoomType = async (room: RoomSummary, type: RoomType) => {
    const set = (t: RoomType | undefined) => setTree((tr) => tr && { ...tr, rooms: tr.rooms.map((r) => (r.id === room.id ? { ...r, type: t } : r)) });
    set(type);
    try {
      await api.setRoomType(room.id, type);
    } catch {
      set(room.type);
      toast("Couldn't change the room type. Check the connection and try again.");
    }
  };

  const renameSketch = async (room: RoomSummary, sketchName: string) => {
    const set = (n: string) => setTree((t) => t && { ...t, rooms: t.rooms.map((r) => (r.id === room.id ? { ...r, sketchName: n } : r)) });
    set(sketchName);
    try {
      await api.renameSketch(room.id, sketchName);
    } catch {
      set(room.sketchName);
      toast("Couldn't rename the sketch. Check the connection and try again.");
    }
  };

  const renameOption = async (option: OptionSummary, name: string) => {
    const set = (n: string) =>
      setTree((t) => t && { ...t, rooms: t.rooms.map((r) => ({ ...r, options: r.options.map((o) => (o.id === option.id ? { ...o, name: n } : o)) })) });
    set(name);
    try {
      await api.renameOption(option.id, name);
    } catch {
      set(option.name);
      toast("Couldn't rename the flowmap. Check the connection and try again.");
    }
  };

  // Right-click menu on the cards. Rename from the menu opens the name's text box on the card.
  const menu = useCardMenu(() => void load());
  const [renaming, setRenaming] = useState<{ key: string; n: number } | null>(null);
  const editKey = (key: string) => (renaming?.key === key ? renaming.n : 0);
  const target = (kind: "survey" | "option", id: string, name: string, path: string, extra: Partial<CardTarget> = {}): CardTarget => {
    const s = star(kind, id);
    return {
      kind,
      id,
      name,
      path,
      starred: s.starred,
      onStar: s.onChange,
      onRename: () => setRenaming({ key: `${kind}:${id}`, n: (renaming?.n ?? 0) + 1 }),
      projectId: tree?.id ?? "",
      canEdit,
      ...extra,
    };
  };

  // The room heading's own menu: a room (with its sketch and flowmaps) is copied or trashed as one.
  const [projectMenu, setProjectMenu] = useState<{ x: number; y: number } | null>(null);
  const [roomMenu, setRoomMenu] = useState<{ at: { x: number; y: number }; room: RoomSummary } | null>(null);
  const closeRoomMenu = useCallback(() => setRoomMenu(null), []);
  // The open menu closes itself on a mousedown outside it, the caret's too: then the click shouldn't reopen it.
  const roomMenuWasOpen = useRef(false);
  const duplicateRoom = (room: RoomSummary) =>
    api.duplicate("survey", room.id).then(
      () => (toast(`Duplicated "${room.name}"`), void load()),
      () => toast("Couldn't duplicate the room. Check the connection and try again."),
    );
  const trashRoom = (room: RoomSummary) =>
    api.moveToTrash("survey", room.id).then(
      () => {
        const n = room.options.length;
        toast(`"${room.name}" moved to Recently Deleted with its sketch${n ? ` and ${n} flowmap${n === 1 ? "" : "s"}` : ""}`, {
          label: "Undo",
          run: () => api.restore("survey", room.id).then(() => void load()),
        });
        if (roomFilter === room.id) setRoomFilter(null);
        void load();
      },
      () => toast("Couldn't delete the room. Check the connection and try again."),
    );

  // Room templates: save a room (sketch and flowmaps) for the team, start new rooms from one.
  const saveTemplate = async (room: RoomSummary) => {
    const name = await promptDialog({ title: "Save as template", body: "Your team can start new rooms from it in any project. Photos, floor plan and comments are left out.", label: "Template name", value: room.name, action: "Save template" });
    if (!name?.trim()) return;
    try {
      await api.saveRoomAsTemplate(room.id, name.trim());
      toast(`Saved "${name.trim()}" as a template`);
    } catch {
      toast("Couldn't save the template. Check the connection and try again.");
    }
  };
  const below = (e: React.MouseEvent) => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: b.left, y: b.bottom + 4 };
  };
  // From Template: a new room from a built-in starter or one of the team's templates.
  const [roomTemplates, setRoomTemplates] = useState(false);
  const fromTemplate = async (p: TemplatePick) => {
    if (p.kind === "blank") return;
    setRoomTemplates(false);
    const name = await promptDialog({ title: "New room from template", label: "Room name", value: p.name, action: "Add room" });
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const r = await api.roomFromTemplate(projectId, p.id, name.trim());
      setRoomFilter(null);
      await load();
      toast(`Added "${name.trim()}" from the template`);
      requestAnimationFrame(() => document.getElementById(`room-${r.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      toast("Couldn't add the room from the template. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const session = getSession();
  const canDeleteTemplate = (t: RoomTemplate) => t.createdById === session?.user.id || (session?.role ?? "member") !== "member";
  const deleteTemplate = async (t: RoomTemplate) => {
    if (!(await confirmDialog({ title: `Delete the template "${t.name}"?`, body: "Rooms already made from it keep everything.", action: "Delete template", danger: true }))) return false;
    try {
      await api.deleteTemplate(t.id);
      toast(`Deleted the template "${t.name}"`);
      return true;
    } catch {
      toast("Couldn't delete the template. Check the connection and try again.");
      return false;
    }
  };

  // The header's New button: one menu for everything that can be added to the project.
  const [newMenu, setNewMenu] = useState<{ x: number; y: number } | null>(null);
  const closeNewMenu = useCallback(() => setNewMenu(null), []);
  // The open menu closes itself on a mousedown outside it, the button's too: then the click shouldn't reopen it.
  const newMenuWasOpen = useRef(false);
  const newInvoice = (projectId: string) =>
    api.createInvoice(projectId).then(
      (inv) => navigate(`/invoices/${inv.id}`),
      (e) => toast(e instanceof ApiError ? e.message : "Couldn't make the invoice. Try again."),
    );

  // New Flowmap in the header: for the room in view or selected, else pick one.
  const [pickRoom, setPickRoom] = useState<Anchor | null>(null);
  const headerFlowmap = (e: React.MouseEvent | Anchor) => {
    const all = tree?.rooms ?? [];
    const room = all.find((r) => r.id === (roomFilter ?? sel?.roomId)) ?? (all.length === 1 ? all[0] : null);
    if (room) return void newFlowmap(room);
    setPickRoom("currentTarget" in e ? below(e) : e);
  };

  /**
   * What New adds, ordered for where you are (Aditya, 2026-12-21): inside a
   * room the room's own files come first, on Proposals or Invoices that kind
   * does. The split button's main half runs the first one in one click.
   */
  type NewItem = { id: string; label: string; icon: IconName; title: string; disabled?: boolean; run: (at: Anchor) => void };
  const newItems = (() => {
    const rooms = tree?.rooms.length ?? 0;
    const pid = tree?.id ?? projectId;
    const all: Record<string, NewItem> = {
      room: { id: "room", icon: "area", label: "Room", title: "A new room in this project", run: () => void newRoom(false) },
      sketch: { id: "sketch", icon: "sketch", label: "Sketch", title: "A new room, straight into drawing its sketch", run: () => void newRoom(true) },
      flowmap: { id: "flowmap", icon: "flow", label: "Flowmap", title: rooms ? "A new flowmap" : "Add a room first", disabled: !rooms, run: (at) => headerFlowmap(at) },
      bom: { id: "bom", icon: "bom", label: "BOM", title: "A bill of materials on its own, not linked to a flowmap: type, paste from Excel or look up products like a spreadsheet", run: () => void newBomSheet(pid) },
      proposal: { id: "proposal", icon: "proposal", label: "Proposal", title: "A PDF document of the project's sketches, flowmaps and bills of materials, with your own pages", run: () => void newProposal(pid) },
      drawings: { id: "drawings", icon: "drawings", label: "Drawing package", title: rooms ? "Numbered sheets to build from: wall elevations, signal flow, racks and schedules" : "Add a room first", disabled: !rooms, run: () => void newDrawings(pid) },
      invoice: { id: "invoice", icon: "invoice", label: "Invoice", title: "An invoice for this project", run: () => void newInvoice(pid) },
    };
    const order =
      tab === "proposals" ? ["proposal", "drawings", "invoice", "room", "sketch", "flowmap", "bom"]
      : tab === "drawings" ? ["drawings", "proposal", "invoice", "room", "sketch", "flowmap", "bom"]
      : tab === "invoices" ? ["invoice", "proposal", "drawings", "room", "sketch", "flowmap", "bom"]
      : roomFilter ? ["flowmap", "bom", "sketch", "room", "proposal", "drawings", "invoice"]
      : ["room", "sketch", "flowmap", "bom", "proposal", "drawings", "invoice"];
    // A seat type that can't edit a kind of file doesn't get to add one (rooms and sketches go together).
    const kindOf: Record<string, SeatFileKind | null> = { room: "sketch", sketch: "sketch", flowmap: "flowmap", bom: "bom", proposal: "proposal", drawings: "flowmap", invoice: null };
    const allowed = order.filter((k) => { const kind = kindOf[k]; return !kind || edits(kind); });
    const list = (allowed.length ? allowed : order).map((k) => all[k]!);
    // The room's own files, then the project's: a line between the two groups.
    const roomish = new Set(["sketch", "flowmap", "bom"]);
    const menu: MenuItem[] = [];
    list.forEach((it, i) => {
      if (i > 0 && roomFilter && tab === "rooms" && roomish.has(list[i - 1]!.id) !== roomish.has(it.id)) menu.push("separator");
      menu.push({ label: it.label, icon: it.icon, disabled: it.disabled, onSelect: () => it.run(newMenu ?? { x: 0, y: 0 }) });
    });
    if (edits("sketch")) menu.push("separator", { label: "From Template…", icon: "template", onSelect: () => setRoomTemplates(true) });
    return { main: list[0]!, menu };
  })();

  // The project's own menu, next to its name: everything you can do to the project.
  const renameProject = async () => {
    if (!tree) return;
    const name = await promptDialog({ title: "Rename project", label: "Project name", value: tree.name, action: "Rename" });
    if (!name?.trim() || name.trim() === tree.name) return;
    try {
      await api.renameProject(tree.id, name.trim());
      await load();
    } catch {
      toast("Couldn't rename the project. Check the connection and try again.");
    }
  };
  const duplicateProject = () => {
    if (!tree) return;
    api.duplicate("project", tree.id).then(
      () => toast(`Duplicated "${tree.name}"`),
      () => toast("Couldn't duplicate the project. Check the connection and try again."),
    );
  };
  const deleteProject = async () => {
    if (!tree) return;
    if (!(await confirmDialog({ title: `Delete "${tree.name}"?`, body: "It goes to Recently Deleted, with its rooms, flowmaps and proposals. You can restore it from there.", action: "Delete project", danger: true }))) return;
    try {
      await api.moveToTrash("project", tree.id);
      toast(`"${tree.name}" moved to Recently Deleted`);
      navigate("/projects");
    } catch {
      toast("Couldn't delete the project. Check the connection and try again.");
    }
  };

  // New Flowmap: pick how it starts (blank from the room's sketch, a built-in starter or a team template) and its name.
  const [flowmapFor, setFlowmapFor] = useState<RoomSummary | null>(null);
  const newFlowmap = setFlowmapFor;
  const createFlowmap = async (room: RoomSummary, p: TemplatePick, name: string) => {
    setBusy(true);
    try {
      const o = await api.createOption(room.id, { id: newId("op"), name, ...(p.kind === "blank" ? {} : { templateId: p.id }) });
      setFlowmapFor(null);
      navigate(`/options/${o.id}`);
    } catch {
      toast("Couldn't create the flowmap. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  /** New Room adds the room here (rename it with a double-click); New Sketch also opens its sketch to draw. */
  const newRoom = async (openSketch: boolean) => {
    const name = await promptDialog({ title: openSketch ? "New sketch" : "New room", label: "Room name", value: `Room ${(tree?.rooms.length ?? 0) + 1}`, action: openSketch ? "Create and open" : "Add room" });
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const r = await api.createRoom(projectId, { id: newId("rm"), name: name.trim() });
      if (openSketch) return navigate(`/rooms/${r.id}/survey`);
      setRoomFilter(null);
      await load();
      requestAnimationFrame(() => document.getElementById(`room-${r.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      toast("Couldn't create the room. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <div className="empty page">
        {error} <a {...linkProps("/projects")}>All projects</a>
      </div>
    );
  if (!tree) return <div className="empty page">Loading project…</div>;

  return (
    <div className="home gallery">
      {/* The dashboard's frame: the same brand header, the same height, the same divider across both panes. */}
      <aside className="side home-side">
        <div className="side-brand">
          <a className="side-brand-link grow" title="All projects" {...linkProps("/projects")}>
            <span className="brand-box" aria-label="RiggStudio" role="img">
              <BrandMark size={28} />
            </span>
            <OrgName />
          </a>
          <AccountMenu />
        </div>
        <div className="side-label eyebrow side-label-first">Project</div>
        <div className="side-title">
          <div className="row gap-sm">
            <span className="w-semibold grow">{tree.name}</span>
            <StarButton {...star("project", tree.id)} />
            <button
              type="button"
              className="icon-btn"
              title="Project actions"
              aria-label="Project actions"
              aria-haspopup="menu"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setProjectMenu({ x: r.left, y: r.bottom + 4 });
              }}
            >
              <Icon name="chevron" size="sm" />
            </button>
          </div>
          <div className="muted text-caption">
            {[tree.client, tree.site].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="side-label eyebrow">Rooms</div>
        <button className={`nav-item ${tab === "rooms" && roomFilter === null ? "on" : ""}`} onClick={() => (setRoomFilter(null), setTab("rooms"))}>
          <Icon name="folder" /> <span className="grow">All rooms</span>
          <span className="faint">{tree.rooms.length}</span>
        </button>
        {tree.rooms.map((r) => (
          <button key={r.id} className={`nav-item ${tab === "rooms" && roomFilter === r.id ? "on" : ""}`} onClick={() => (setRoomFilter(r.id), setTab("rooms"))}>
            <Icon name="area" /> <span className="grow ellipsis">{r.name}</span>
            <span className="faint">{r.options.length}</span>
          </button>
        ))}
      </aside>

      <main className="main">
        <div className="main-head">
          <HistoryArrows fallback="/projects" />
          <h1 className="text-h4 grow ellipsis">{tab === "rooms" ? (roomFilter ? tree.rooms.find((r) => r.id === roomFilter)?.name : "All rooms") : PROJECT_TABS.find((t) => t.id === tab)!.label}</h1>
          {canEdit ? (
            <>
              <div className="btn-split" role="group" aria-label="New" data-tour="project-new">
                <button type="button" className="btn" disabled={busy || newItems.main.disabled} onClick={(e) => newItems.main.run(below(e))} title={newItems.main.title}>
                  <Icon name="plus" size="sm" /> New {newItems.main.label}
                </button>
                <button
                  type="button"
                  className={`btn${newMenu ? " on" : ""}`}
                  disabled={busy}
                  aria-haspopup="menu"
                  aria-expanded={!!newMenu}
                  aria-label="More to add"
                  title="Add a room, sketch, flowmap, BOM, proposal, drawing package or invoice"
                  onMouseDown={() => (newMenuWasOpen.current = !!newMenu)}
                  onClick={(e) => {
                    if (newMenuWasOpen.current) return void (newMenuWasOpen.current = false);
                    const g = (e.currentTarget.parentElement ?? e.currentTarget).getBoundingClientRect();
                    setNewMenu({ x: g.left, y: g.bottom + gap.xs });
                  }}
                >
                  <Icon name="chevron" size="sm" />
                </button>
              </div>
            </>
          ) : (
            <span className="chip" title="You can open and read everything in this project, but not change it.">
              <Icon name="eye" size="sm" /> View only
            </span>
          )}
          <button className="btn primary" onClick={() => shareProject({ projectId: tree.id })} title="Who has access to this project">
            <Icon name="share" size="sm" /> Share
          </button>
          <NewUpdates show={remote.updates} onSync={load} what="this project" />
          <button className="icon-btn" title="Refresh" onClick={() => void load()}>
            <Icon name="history" />
          </button>
        </div>
        <div className="seg project-tabs" data-tour="project-tabs" role="tablist" aria-label="Show">
          {PROJECT_TABS.filter((t) => (t.id !== "proposals" || sees("proposal")) && (t.id !== "drawings" || sees("flowmap"))).map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} size="sm" /> {t.label}
              {t.id === "drawings" && drawings.length > 0 && <span className="faint">{drawings.length}</span>}
              {t.id === "proposals" && proposals.length > 0 && <span className="faint">{proposals.length}</span>}
            </button>
          ))}
        </div>
        {tab === "invoices" && <ProjectInvoices projectId={tree.id} canEdit={canEdit} />}
        {tab === "proposals" && proposals.length === 0 && (
          <div className="empty">No proposals yet.{canEdit ? " Make one with Proposal above: the project's sketches, flowmaps and BOMs in a document your client can accept." : ""}</div>
        )}
        {tab === "drawings" && sees("flowmap") && drawings.length === 0 && (
          <div className="empty">
            No drawing packages yet.
            {edits("flowmap") ? (tree.rooms.length ? " Make one with New above: numbered sheets with the wall elevations, signal flow, racks and schedules of the rooms." : " Add a room and its flowmap first.") : ""}
          </div>
        )}
        {tab === "drawings" && sees("flowmap") && drawings.length > 0 && (
          <section className="room" aria-label="Drawing packages">
            <div className="sheets">
              {drawings.map((d) => {
                const issued = d.latestIssue ? `Rev ${d.latestIssue.rev}, ${issuePurposeLabel(d.latestIssue.purpose).toLowerCase()}` : "Not issued yet";
                return (
                  <div key={d.id} className="project-card">
                    <SelectCard
                      selected={selProposal === d.id}
                      onSelect={() => setSelProposal(d.id)}
                      onOpen={() => openFile(`/drawings/${d.id}`)}
                      onMenu={(e) => setDrawingsMenu({ at: { x: e.clientX, y: e.clientY }, d })}
                      title={`${SHEET_SIZES[d.paper as SheetSize]?.label ?? d.paper} · ${issued}${d.createdByName ? ` · by ${d.createdByName}` : ""}`}
                    >
                      <div className="sheet proposal-sheet">
                        <ProposalThumb name={d.name} project={issued} portrait={false} />
                      </div>
                      <CardFoot kind="drawings" name={d.name} sub={`${tree.name} · Edited ${ago(d.updatedAt)}`} />
                    </SelectCard>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {/* Starter templates live inside a project (Aditya): picking one adds a room with its sketch and flowmap. */}
        {tab === "rooms" && edits("sketch") && !roomFilter && <TemplateStrip busy={busy} onPick={(t) => void fromTemplate({ kind: "starter", id: t.id, name: t.name })} onSeeAll={() => setRoomTemplates(true)} />}
        {tab === "rooms" && rooms.length === 0 && <div className="empty">No rooms yet. Add one with New above, or survey it on site with the Rigg Survey app; it appears here once synced.</div>}
        {tab === "proposals" && sees("proposal") && proposals.length > 0 && (
          <section className="room" aria-label="Proposals">
            <div className="sheets">
              {proposals.map((p) => (
                <div key={p.id} className="project-card">
                  <SelectCard
                    selected={selProposal === p.id}
                    onSelect={() => setSelProposal(p.id)}
                    onOpen={() => openFile(`/proposals/${p.id}`)}
                    onMenu={(e) => setProposalMenu({ at: { x: e.clientX, y: e.clientY }, p })}
                    title={`${PAPER_SIZES[p.paper as PaperSize]?.label ?? p.paper} ${p.orientation} · ${p.blockCount} parts${p.createdByName ? ` · by ${p.createdByName}` : ""}`}
                  >
                    <div className="sheet proposal-sheet">
                      <ProposalThumb name={p.name} project={tree.name} portrait={p.orientation === "portrait"} />
                    </div>
                    <CardFoot kind="proposal" name={p.name} sub={`${tree.name} · Edited ${ago(p.updatedAt)}`} />
                  </SelectCard>
                </div>
              ))}
            </div>
          </section>
        )}
        {tab === "rooms" && !roomFilter && sees("bom") && sheets.length > 0 && (
          <section className="room" aria-label="Bills of materials">
            <div className="room-head">
              <strong className="room-name grow">Bills of materials</strong>
            </div>
            <div className="sheets">
              {sheets.map((b) => (
                <div key={b.id} className="project-card">
                  <SelectCard
                    selected={selProposal === b.id}
                    onSelect={() => setSelProposal(b.id)}
                    onOpen={() => openFile(`/boms/${b.id}`)}
                    onMenu={(e) => setSheetMenu({ at: { x: e.clientX, y: e.clientY }, b })}
                    title={`${plural(b.lineCount, "line")}${b.sourceOptionId ? " · Unlinked from a flowmap" : ""}${b.createdByName ? ` · by ${b.createdByName}` : ""}`}
                  >
                    <div className="sheet proposal-sheet">
                      <BomThumb eyebrow={b.sourceOptionId ? "Unlinked" : "Independent"} lines={b.lineCount} />
                    </div>
                    <CardFoot kind="bom" name={b.name} sub={`${tree.name} · Edited ${ago(b.updatedAt)}`} />
                  </SelectCard>
                </div>
              ))}
            </div>
          </section>
        )}
        {tab === "rooms" && rooms.filter((room) => sees("sketch") || (sees("flowmap") && room.options.length) || (sees("bom") && room.options.some((o) => linkedBomsOf(o).length))).map((room) => (
          <section key={room.id} id={`room-${room.id}`} className="room">
            <div className="room-head" onContextMenu={(e) => (e.preventDefault(), edits("sketch") && setRoomMenu({ at: { x: e.clientX, y: e.clientY }, room }))}>
              <strong className="room-name">
                <EditableName value={room.name} readOnly={!edits("sketch")} onRename={(name) => void renameRoom(room, name)} editKey={editKey(`room:${room.id}`)} />
                {room.code && <span className="faint mono w-regular">{room.code}</span>}
              </strong>
              <span className="room-type-tag" title="Room type">{roomTypeLabel(room.type)}</span>
              {canEdit && (
                <button
                  type="button"
                  className={`icon-btn file-caret room-caret${roomMenu?.room.id === room.id ? " on" : ""}`}
                  aria-haspopup="menu"
                  aria-expanded={roomMenu?.room.id === room.id}
                  title="Room options"
                  aria-label={`${room.name} options`}
                  onMouseDown={() => (roomMenuWasOpen.current = roomMenu?.room.id === room.id)}
                  onClick={(e) => {
                    if (roomMenuWasOpen.current) return void (roomMenuWasOpen.current = false);
                    const r = e.currentTarget.getBoundingClientRect();
                    setRoomMenu({ at: { x: r.left, y: r.bottom + gap.xs }, room });
                  }}
                >
                  <Icon name="chevron" size="sm" />
                </button>
              )}
            </div>
            <div className="sheets" data-tour="room-files">
              {sees("sketch") && (
              <SheetCard
                selected={sel?.kind === "survey" && sel.roomId === room.id}
                onSelect={() => setSel({ kind: "survey", roomId: room.id })}
                onOpen={() => openFile(`/rooms/${room.id}/survey`)}
                kind="survey"
                name={room.sketchName || "Sketch"}
                onRename={edits("sketch") ? (n) => void renameSketch(room, n) : undefined}
                editKey={editKey(`survey:${room.id}`)}
                onMenu={(e) =>
                  menu.open(e, target("survey", room.id, room.sketchName || "Sketch", `/rooms/${room.id}/survey`))
                }
                star={star("survey", room.id)}
                project={tree.name}
                edited={room.updatedAt}
                detail={sketchDetail(room)}
              >
                <SurveyThumb roomId={room.id} stamp={room.updatedAt} title={room.name} />
              </SheetCard>
              )}
              {room.options.filter(() => sees("flowmap")).map((o, i) => (
                <SheetCard
                  key={o.id}
                  selected={sel?.kind === "option" && sel.optionId === o.id}
                  onSelect={() => setSel({ kind: "option", roomId: room.id, optionId: o.id })}
                  onOpen={() => openFile(`/options/${o.id}`)}
                  kind="flowmap"
                  name={o.name}
                  onRename={edits("flowmap") ? (n) => void renameOption(o, n) : undefined}
                  editKey={editKey(`option:${o.id}`)}
                  onMenu={(e) => menu.open(e, target("option", o.id, o.name, `/options/${o.id}`))}
                  star={star("option", o.id)}
                  project={tree.name}
                  edited={o.updatedAt}
                  detail={flowmapDetail(o)}
                >
                  <FlowThumb optionId={o.id} version={o.version} title={room.name} />
                </SheetCard>
              ))}
              {/* A flowmap's linked BOMs, once someone has made one: each a file of its own beside it. */}
              {room.options.flatMap((o) => (sees("bom") ? linkedBomsOf(o).map((b) => ({ o, b, key: `bom:${o.id}${b.id ? `/${b.id}` : ""}` })) : [])).map(({ o, b, key }) => (
                <div key={key} className="project-card">
                  <SelectCard
                    selected={selProposal === key}
                    onSelect={() => setSelProposal(key)}
                    onOpen={() => openFile(linkedBomPath(o.id, b.id))}
                    onMenu={(e) => setLinkedMenu({ at: { x: e.clientX, y: e.clientY }, optionId: o.id, bomId: b.id })}
                    title={`Linked to ${o.name}: lines are counted from the flowmap\nBOM total ${b.grandTotal ? formatMoney(b.grandTotal) : "—"}`}
                  >
                    <div className="sheet proposal-sheet">
                      <BomThumb eyebrow={`Linked · ${o.name}`} total={b.grandTotal ? formatMoney(b.grandTotal) : undefined} />
                    </div>
                    <CardFoot kind="bom" name={b.name} sub={`${tree.name} · Edited ${ago(o.updatedAt)}`} />
                  </SelectCard>
                </div>
              ))}
            </div>
          </section>
        ))}
        <HelpMenu fixed tour="project" canEdit={canEdit} guide={{ slug: "create-your-first-project", label: "Project guide" }} />
      </main>

      {sheetMenu && (
        <ContextMenu
          at={sheetMenu.at}
          label="BOM"
          onClose={() => setSheetMenu(null)}
          items={[
            { label: "Open", onSelect: () => navigate(`/boms/${sheetMenu.b.id}`) },
            {
              label: "Duplicate",
              disabled: !canEdit,
              onSelect: () => void api.duplicateBomSheet(sheetMenu.b.id).then(() => load(), () => toast("Couldn't duplicate the BOM.")),
            },
            "separator",
            {
              label: "Delete BOM",
              danger: true,
              disabled: !canEdit,
              onSelect: async () => {
                const b = sheetMenu.b;
                if (!(await confirmDialog({ title: `Delete ${b.name}?`, body: "Its rows are deleted. Flowmaps and their BOMs stay as they are.", action: "Delete BOM", danger: true }))) return;
                await api.deleteBomSheet(b.id).then(() => load(), () => toast("Couldn't delete the BOM."));
              },
            },
          ]}
        />
      )}
      {linkedMenu && (
        <ContextMenu
          at={linkedMenu.at}
          label="BOM"
          onClose={() => setLinkedMenu(null)}
          items={[
            { label: "Open", onSelect: () => navigate(linkedBomPath(linkedMenu.optionId, linkedMenu.bomId)) },
            ...(sees("flowmap") ? [{ label: "Open flowmap", onSelect: () => navigate(`/options/${linkedMenu.optionId}`) }] : []),
          ]}
        />
      )}
      {drawingsMenu && (
        <ContextMenu
          at={drawingsMenu.at}
          label="Drawing package"
          onClose={() => setDrawingsMenu(null)}
          items={[
            { label: "Open", onSelect: () => navigate(`/drawings/${drawingsMenu.d.id}`) },
            ...(edits("flowmap")
              ? ([
                  { label: "Duplicate", onSelect: () => void api.duplicateDrawingPackage(drawingsMenu.d.id).then(() => load(), () => toast("Couldn't duplicate the drawing package.")) },
                  "separator",
                  { label: "Delete drawing package", danger: true, onSelect: () => void deleteDrawings(drawingsMenu.d).then((gone) => (gone ? load() : undefined)) },
                ] satisfies MenuItem[])
              : []),
          ]}
        />
      )}
      {proposalMenu && (
        <ContextMenu
          at={proposalMenu.at}
          label="Proposal"
          onClose={() => setProposalMenu(null)}
          items={[
            { label: "Open", onSelect: () => navigate(`/proposals/${proposalMenu.p.id}`) },
            {
              label: "Duplicate",
              disabled: !canEdit,
              onSelect: () => void api.duplicateProposal(proposalMenu.p.id).then(() => load(), (e) => isPlanLimit(e) || toast("Couldn't duplicate the proposal.")),
            },
            "separator",
            {
              label: "Delete proposal",
              danger: true,
              disabled: !canEdit,
              onSelect: async () => {
                const p = proposalMenu.p;
                if (!(await confirmDialog({ title: `Delete ${p.name}?`, body: "The sketches, flowmaps and BOMs it shows stay in the project.", action: "Delete proposal", danger: true }))) return;
                await api.deleteProposal(p.id).then(() => load(), () => toast("Couldn't delete the proposal."));
              },
            },
          ]}
        />
      )}
      {pickRoom && (
        <Popover anchor={pickRoom} onClose={() => setPickRoom(null)} width="sm">
          <div className="popover-head">
            <div className="eyebrow">New flowmap for</div>
          </div>
          <div className="popover-list">
            {tree.rooms.map((r) => (
              <button key={r.id} className="popover-item" onClick={() => (setPickRoom(null), newFlowmap(r))}>
                <Icon name="area" size="sm" />
                <span className="grow ellipsis">{r.name}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
      {roomTemplates && (
        <TemplatesDialog
          title="New room from template"
          note="The room gets the template's sketch and flowmaps."
          canDeleteTeam={canDeleteTemplate}
          onDeleteTeam={deleteTemplate}
          onPick={fromTemplate}
          onClose={() => setRoomTemplates(false)}
        />
      )}
      {flowmapFor && (
        <TemplatesDialog
          title="New flowmap"
          note={`In ${flowmapFor.name}. Start blank from the room's sketch, or from a ready design with devices, cables and a rack.`}
          nameLabel="Flowmap name"
          name={`Option ${String.fromCharCode(65 + flowmapFor.options.length)}`}
          blank={{ label: "Blank", sub: "From the room's sketch" }}
          canDeleteTeam={canDeleteTemplate}
          onDeleteTeam={deleteTemplate}
          onPick={(p, name) => createFlowmap(flowmapFor, p, name)}
          onClose={() => setFlowmapFor(null)}
        />
      )}
      {menu.element}
      {newMenu && (
        <ContextMenu
          at={newMenu}
          label="New"
          onClose={closeNewMenu}
          items={newItems.menu}
        />
      )}
      {projectMenu && (
        <ContextMenu
          at={projectMenu}
          label="Project actions"
          onClose={() => setProjectMenu(null)}
          items={[
            ...(canEdit
              ? ([
                  { label: "Room", onSelect: () => void newRoom(false) },
                  { label: "Sketch", onSelect: () => void newRoom(true) },
                  { label: "From Template…", onSelect: () => setRoomTemplates(true) },
                  { label: "Flowmap", disabled: !tree.rooms.length, onSelect: () => headerFlowmap(projectMenu) },
                  { label: "Proposal…", onSelect: () => newProposal(tree.id) },
                  ...(edits("flowmap") ? [{ label: "Drawing package", disabled: !tree.rooms.length, onSelect: () => void newDrawings(tree.id) }] : []),
                  "separator",
                ] as const)
              : []),
            {
              label: `Currency and Taxes${tree.resolvedPricing ? ` (${pricingText(tree.resolvedPricing)})` : ""}…`,
              disabled: !canEdit,
              onSelect: () => editProjectPricing(tree.id, canEdit, () => void load()),
            },
            { label: "Share…", onSelect: () => shareProject({ projectId: tree.id }) },
            "separator",
            { label: "Open in New Tab", onSelect: () => window.open(`${window.location.origin}/projects/${encodeURIComponent(tree.id)}`, "_blank", "noopener") },
            ...(canEdit
              ? ([
                  { label: "Rename…", onSelect: () => void renameProject() },
                  { label: "Duplicate", onSelect: duplicateProject },
                  "separator",
                  { label: "Delete", danger: true, onSelect: () => void deleteProject() },
                ] as const)
              : []),
          ]}
        />
      )}
      {roomMenu && (
        <ContextMenu
          at={roomMenu.at}
          label="Room actions"
          onClose={closeRoomMenu}
          items={[
            { label: "Rename", onSelect: () => setRenaming({ key: `room:${roomMenu.room.id}`, n: (renaming?.n ?? 0) + 1 }) },
            {
              label: "Room type",
              detail: roomTypeLabel(roomMenu.room.type),
              items: ROOM_TYPES.map((t) => ({
                label: t.label,
                checked: toRoomType(roomMenu.room.type) === t.id,
                onSelect: () => void setRoomType(roomMenu.room, t.id),
              })),
            },
            "separator",
            { label: "Duplicate Room", onSelect: () => void duplicateRoom(roomMenu.room) },
            { label: "Move to Project…", onSelect: () => moveToProject({ roomId: roomMenu.room.id, fromProjectId: tree.id, noun: "room", onMoved: () => void load() }) },
            { label: "Save as Template…", onSelect: () => void saveTemplate(roomMenu.room) },
            "separator",
            { label: "Delete Room", danger: true, onSelect: () => void trashRoom(roomMenu.room) },
          ]}
        />
      )}
    </div>
  );
}

/** A drawing-sheet card: the preview, then its name and details underneath. */
function SheetCard({
  kind,
  selected,
  onSelect,
  onOpen,
  name,
  project,
  edited,
  detail,
  bom,
  onRename,
  editKey,
  onMenu,
  star,
  children,
}: {
  kind: FileKind;
  selected: boolean;
  onSelect: () => void;
  onOpen?: () => void;
  name: string;
  project: string;
  edited: string;
  /** Status and counts, shown in the card's hover tooltip. */
  detail: string;
  /** A flowmap's bill of materials, as a tool beside the star. */
  bom?: string;
  /** Makes the name editable in place (double-click it). */
  onRename?: (name: string) => void;
  /** Bumped by the menu's Rename to open the name's text box. */
  editKey?: number;
  onMenu?: (e: MouseEvent | { clientX: number; clientY: number }) => void;
  star: { what: string; starred: boolean; onChange: (on: boolean) => void };
  children: ReactNode;
}) {
  return (
    <div className="project-card">
      <SelectCard selected={selected} onSelect={onSelect} onOpen={onOpen} onMenu={onMenu} title={detail}>
        <div className="sheet">{children}</div>
        <CardFoot kind={kind} name={onRename ? <EditableName value={name} readOnly={false} onRename={onRename} editKey={editKey} /> : name} sub={`${project} · Edited ${ago(edited)}`} />
      </SelectCard>
      <div className="cover-tools">
        {bom && (
          <a className="star-btn" title="Bill of materials" aria-label="Open the bill of materials" {...linkProps(bom)} onDoubleClick={(e) => e.stopPropagation()}>
            <Icon name="bom" size="sm" />
          </a>
        )}
        <StarButton {...star} />
      </div>
    </div>
  );
}

/** A sketch card's tooltip: who surveyed it, counts and its latest kept version. */
function sketchDetail(room: RoomSummary): string {
  return [
    room.surveyedBy ? `Surveyed by ${room.surveyedBy}` : "",
    `${plural(room.areaCount, "area")} · ${plural(room.objectCount, "object")}`,
    room.sketchRev ? `Latest version v${room.sketchRev}` : "No versions kept yet",
  ].filter(Boolean).join("\n");
}

/** A flowmap card's tooltip: status and version, counts, BOM total and when it was updated. */
function flowmapDetail(o: OptionSummary): string {
  return [
    `${STATUS_LABEL[o.status]} · Version ${o.version}`,
    `${plural(o.objectCount, "object")} · ${plural(o.connectionCount, "connection")}`,
    `BOM total ${o.grandTotal ? formatMoney(o.grandTotal) : "—"}`,
    `Updated ${when(o.updatedAt)}`,
  ].join("\n");
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A BOM card's picture: a small sheet with ruled lines and its total. */
function BomThumb({ eyebrow, total, lines }: { eyebrow: string; total?: string; lines?: number }) {
  return (
    <div className="proposal-thumb bom-thumb" aria-hidden="true">
      <span className="proposal-thumb-eyebrow ellipsis">{eyebrow}</span>
      <span className="bom-thumb-rules" />
      <span className="proposal-thumb-title mono">{total ?? (lines !== undefined ? plural(lines, "line") : "")}</span>
    </div>
  );
}

/** A proposal card's picture: a small printed cover with its name. */
function ProposalThumb({ name, project, portrait }: { name: string; project: string; portrait: boolean }) {
  return (
    <div className={`proposal-thumb${portrait ? " portrait" : ""}`} aria-hidden="true">
      <span className="proposal-thumb-eyebrow ellipsis">{project}</span>
      <span className="proposal-thumb-title">{name}</span>
    </div>
  );
}
