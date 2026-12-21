import type { ItemKind } from "@signal/client";
import { useCallback, useState, type MouseEvent, type ReactNode } from "react";
import { api } from "../api";
import { navigate } from "../router";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { shareProject } from "./ShareDialog";
import { newProposal } from "../proposal/newProposal";
import { editProjectPricing } from "./PricingDialog";
import { toast } from "./Toast";

/** What a card's right-click menu acts on. */
export type CardTarget = {
  kind: ItemKind;
  id: string;
  name: string;
  /** Where it opens. */
  path: string;
  starred: boolean;
  onStar: (on: boolean) => void;
  /** Start renaming in place, on the card. */
  onRename: () => void;
  /** Shown on Recent: adds "Remove from Recent". */
  inRecent?: boolean;
  /** The project it belongs to (itself, for a project): Share opens its access. */
  projectId: string;
  /** False for people who can only view: no Duplicate, Rename or Move to Trash. */
  canEdit?: boolean;
};

const NOUN: Record<ItemKind, string> = { project: "project", survey: "sketch", option: "flowmap" };
const url = (path: string) => new URL(path, window.location.origin).toString();

async function copyLink(path: string, note = "Link copied") {
  try {
    await navigator.clipboard.writeText(url(path));
    toast(note);
  } catch {
    toast("Couldn't copy the link.");
  }
}

/**
 * The right-click menu for project, sketch and flowmap cards. `onChanged`
 * reloads the page's list after a copy, a move to the Trash or a restore.
 */
export function useCardMenu(onChanged: () => void): { open: (e: MouseEvent | { clientX: number; clientY: number }, t: CardTarget) => void; element: ReactNode } {
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; t: CardTarget } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const open = useCallback((e: MouseEvent | { clientX: number; clientY: number }, t: CardTarget) => {
    if ("preventDefault" in e) e.preventDefault();
    setMenu({ at: { x: e.clientX, y: e.clientY }, t });
  }, []);

  const items = (t: CardTarget): MenuItem[] => {
    const fail = (what: string) => () => toast(`Couldn't ${what}. Check the connection and try again.`);
    const items: MenuItem[] = [
      { label: "Open", onSelect: () => navigate(t.path) },
      { label: "Open in New Tab", onSelect: () => window.open(url(t.path), "_blank", "noopener") },
      "separator",
      { label: t.starred ? "Remove from Favorites" : "Add to Favorites", onSelect: () => t.onStar(!t.starred) },
      { label: "Copy Link", onSelect: () => void copyLink(t.path) },
      { label: "Share…", onSelect: () => shareProject({ projectId: t.projectId, item: t.kind === "project" ? undefined : `This ${NOUN[t.kind]}`, path: t.path }) },
    ];
    if (t.kind === "project")
      items.push(
        { label: "Proposal…", disabled: t.canEdit === false, onSelect: () => void newProposal(t.projectId) },
        { label: "Currency and Taxes…", disabled: t.canEdit === false, onSelect: () => editProjectPricing(t.projectId, t.canEdit !== false, onChanged) },
      );
    if (t.canEdit === false) {
      if (t.inRecent) items.push("separator", { label: "Remove from Recent", onSelect: () => api.removeRecent(t.kind, t.id).then(onChanged, fail("remove it from Recent")) });
      return items;
    }
    // A sketch is its room's: it can't be copied or trashed on its own (the room heading's menu does that).
    if (t.kind === "survey") {
      items.push("separator", { label: "Rename", onSelect: t.onRename });
      if (t.inRecent) items.push({ label: "Remove from Recent", onSelect: () => api.removeRecent(t.kind, t.id).then(onChanged, fail("remove it from Recent")) });
      return items;
    }
    items.push(
      "separator",
      {
        label: "Duplicate",
        onSelect: () =>
          api.duplicate(t.kind, t.id).then(() => {
            toast(`Duplicated "${t.name}"`);
            onChanged();
          }, fail("duplicate it")),
      },
      { label: "Rename", onSelect: t.onRename },
    );
    if (t.inRecent)
      items.push({
        label: "Remove from Recent",
        onSelect: () => api.removeRecent(t.kind, t.id).then(onChanged, fail("remove it from Recent")),
      });
    items.push("separator", {
      label: "Delete",
      danger: true,
      onSelect: () =>
        api.moveToTrash(t.kind, t.id).then(() => {
          toast(`"${t.name}" moved to Recently Deleted`, {
            label: "Undo",
            run: () => api.restore(t.kind, t.id).then(onChanged, fail("restore it")),
          });
          onChanged();
        }, fail("delete it")),
    });
    return items;
  };

  return {
    open,
    element: menu && <ContextMenu at={menu.at} items={items(menu.t)} label={`${NOUN[menu.t.kind]} actions`} onClose={close} />,
  };
}
