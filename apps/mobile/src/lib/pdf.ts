import { productLookup, type RoomDesign } from "@signal/core";
import { surveyReportHtml } from "@signal/report";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { State } from "./store";

/** Build the survey review PDF for a room and open the share sheet. */
export async function shareSurveyPdf(state: State, roomId: string, option?: { name: string; design: RoomDesign }): Promise<void> {
  const local = state.rooms[roomId];
  if (!local) throw new Error("Room not found on this device");
  const project = state.trees[local.meta.projectId] ?? state.projects.find((p) => p.id === local.meta.projectId);
  const html = surveyReportHtml({
    project: { name: project?.name ?? "", client: project?.client, site: project?.site },
    room: {
      name: local.meta.name,
      code: local.meta.code,
      description: local.meta.description,
      surveyedBy: local.meta.surveyedBy || state.settings.userName,
      assignedTo: local.meta.assignedTo,
      date: local.meta.surveySubmittedAt ?? new Date().toISOString(),
    },
    survey: local.survey,
    option,
    lookup: productLookup(state.catalog),
  });
  if (Platform.OS === "web") {
    const w = window.open("", "_blank");
    w?.document.write(html);
    w?.document.close();
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { UTI: ".pdf", mimeType: "application/pdf", dialogTitle: `${local.meta.name} survey` });
  } else {
    await Print.printAsync({ uri });
  }
}
