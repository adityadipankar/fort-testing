import { defaultLengthUnit } from "@signal/core";
import type { PackageIssueSummary } from "@signal/client";
import { api } from "../api";
import { navigate } from "../router";
import { confirmDialog } from "../ui/Dialog";
import { toast } from "../ui/Toast";

/** Make a drawing package from the project's rooms and open it. */
export async function newDrawings(projectId: string): Promise<void> {
  await api.createDrawingPackage(projectId, { unit: defaultLengthUnit(navigator.language) }).then(
    (p) => navigate(`/drawings/${p.id}`),
    () => toast("Couldn't make the drawing package."),
  );
}

/** Ask, then delete a package. True once it's gone. */
export async function deleteDrawings(p: { id: string; name: string; latestIssue: PackageIssueSummary | null }): Promise<boolean> {
  const body = p.latestIssue ? "Every revision you issued is deleted with it. The flowmaps stay in the project." : "The flowmaps it shows stay in the project.";
  if (!(await confirmDialog({ title: `Delete ${p.name}?`, body, action: "Delete drawing package", danger: true }))) return false;
  return api.deleteDrawingPackage(p.id).then(
    () => true,
    () => (toast("Couldn't delete the drawing package."), false),
  );
}
