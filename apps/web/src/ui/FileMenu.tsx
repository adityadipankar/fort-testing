import { gap } from "@signal/tokens";
import type { ItemKind } from "@signal/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { navigate } from "../router";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { EditableName } from "./EditableName";
import { Icon } from "./Icon";
import { KindTile, type FileKind } from "./KindTile";
import { moveToProject } from "./MoveDialog";
import { toast } from "./Toast";

/**
 * The file's name in an editor's top bar, with a menu beside it for this file
 * (as in Figma): rename, view, version history, export, favorites, duplicate,
 * move and delete. `menu` gets a function that opens the name for renaming.
 * Every editor's reads the same: the file type's tile (`kind`), the name with
 * its menu, and the `project` the file is in underneath.
 */
export function FileName({ name, project, kind, readOnly, onRename, menu, label }: { name: string; project?: string; kind: FileKind; readOnly: boolean; onRename: (name: string) => void; menu: (startRename: () => void) => MenuItem[]; label: string }) {
  const [editKey, setEditKey] = useState(0);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  // The open menu closes itself on a mousedown outside it, this button's too: then the click shouldn't reopen it.
  const wasOpen = useRef(false);
  return (
    <div className="file-kind">
      <KindTile kind={kind} />
      <div className="file-name" data-tour="file-menu">
        <div className="file-title">
          <EditableName value={name} readOnly={readOnly} onRename={onRename} editKey={editKey} />
          <button
            type="button"
            className={`icon-btn file-caret${at ? " on" : ""}`}
            aria-haspopup="menu"
            aria-expanded={!!at}
            title={`${label} options`}
            aria-label={`${label} options`}
            onMouseDown={() => (wasOpen.current = !!at)}
            onClick={(e) => {
              if (wasOpen.current) return void (wasOpen.current = false);
              const r = e.currentTarget.getBoundingClientRect();
              setAt({ x: r.left, y: r.bottom + gap.xs });
            }}
          >
            <Icon name="chevron" size="sm" />
          </button>
        </div>
        {project && <span className="file-project" title={`Project: ${project}`}>{project}</span>}
        {at && <ContextMenu at={at} items={menu(() => setEditKey((k) => k + 1))} label={`${label} options`} onClose={close} />}
      </div>
    </div>
  );
}

/** Whether this person has starred a sketch or flowmap, and a way to change it. */
export function useStar(kind: ItemKind, id: string): { starred: boolean; setStarred: (on: boolean) => void } {
  const [starred, set] = useState(false);
  useEffect(() => {
    let live = true;
    api.myFiles().then(
      (f) => live && set(f.favorites.some((x) => x.kind === kind && x.id === id)),
      () => {},
    );
    return () => void (live = false);
  }, [kind, id]);
  const setStarred = (on: boolean) => {
    set(on);
    api.star(kind, id, on).then(
      () => toast(on ? "Added to Favorites" : "Removed from Favorites"),
      () => (set(!on), toast("Couldn't change Favorites. Check the connection and try again.")),
    );
  };
  return { starred, setStarred };
}

const fail = (what: string) => () => toast(`Couldn't ${what}. Check the connection and try again.`);

/**
 * The menu items every file shares: favorites, duplicate, move to another
 * project and delete. A sketch is its room's: copying, moving or deleting it
 * takes the room's flowmaps along; a flowmap moves with its room and sketch.
 */
export function fileActions(f: {
  kind: "survey" | "option";
  id: string;
  name: string;
  roomId: string;
  projectId: string;
  canEdit: boolean;
  star: { starred: boolean; setStarred: (on: boolean) => void };
  /** Called after a move, to reload what is shown. */
  onMoved?: () => void;
}): MenuItem[] {
  const noun = f.kind === "survey" ? "sketch" : "flowmap";
  const items: MenuItem[] = [{ label: f.star.starred ? "Remove from Favorites" : "Add to Favorites", onSelect: () => f.star.setStarred(!f.star.starred) }];
  if (!f.canEdit) return items;
  items.push(
    {
      label: "Duplicate",
      onSelect: () =>
        api.duplicate(f.kind, f.id).then((copy) => {
          toast(`Duplicated "${f.name}"`);
          navigate(f.kind === "survey" ? `/rooms/${copy.id}/survey` : `/options/${copy.id}`);
        }, fail(`duplicate the ${noun}`)),
    },
    { label: "Move to Project…", onSelect: () => moveToProject({ roomId: f.roomId, fromProjectId: f.projectId, noun, onMoved: f.onMoved }) },
    "separator",
    {
      label: "Delete",
      danger: true,
      onSelect: () =>
        api.moveToTrash(f.kind, f.id).then(() => {
          toast(`"${f.name}" moved to Recently Deleted`, { label: "Undo", run: () => api.restore(f.kind, f.id).then(() => navigate(f.kind === "survey" ? `/rooms/${f.id}/survey` : `/options/${f.id}`)) });
          // In the same tab, so its Undo stays on screen.
          navigate(`/projects/${f.projectId}`, { replace: true });
        }, fail(`delete the ${noun}`)),
    },
  );
  return items;
}
