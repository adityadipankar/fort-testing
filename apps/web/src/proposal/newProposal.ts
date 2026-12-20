import { api } from "../api";
import { navigate } from "../router";
import { toast } from "../ui/Toast";

/** Start a proposal for a project (its sketches and default flowmaps, ready to edit) and open it. */
export async function newProposal(projectId: string): Promise<void> {
  try {
    const p = await api.createProposal(projectId);
    navigate(`/proposals/${p.id}`);
  } catch {
    toast("Couldn't start a proposal. Check the connection and try again.");
  }
}
