import { api } from "../api";
import { navigate } from "../router";
import { toast } from "../ui/Toast";

/** Start an independent BOM (one empty section, in the project's currency) and open it. */
export async function newBomSheet(projectId: string): Promise<void> {
  try {
    const b = await api.createBomSheet(projectId);
    navigate(`/boms/${b.id}`);
  } catch {
    toast("Couldn't start a BOM. Check the connection and try again.");
  }
}
