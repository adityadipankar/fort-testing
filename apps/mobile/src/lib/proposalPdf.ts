import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import { Platform } from "react-native";
import type { Store } from "./store";

const PT_PER_MM = 72 / 25.4;

export interface ProposalPdf {
  /** The PDF on this phone. In the browser build there is no file, only the page. */
  uri: string | null;
  html: string;
  pages: number;
}

/** The proposal as the client gets it, made into a PDF on this phone and named after it. */
export async function proposalPdf(store: Store, proposalId: string): Promise<ProposalPdf> {
  // iOS shrinks what it prints; Android and the browser use CSS millimetres.
  const p = await store.api().proposalPrint(proposalId, Platform.OS === "ios" ? "points" : "css");
  if (Platform.OS === "web") return { uri: null, html: p.html, pages: p.pageCount };
  const { uri } = await Print.printToFileAsync({
    html: p.html,
    width: Math.round(p.widthMm * PT_PER_MM),
    height: Math.round(p.heightMm * PT_PER_MM),
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  const named = new File(Paths.cache, `${p.name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim().slice(0, 80) || "Proposal"}.pdf`);
  await new File(uri).move(named, { overwrite: true });
  // Android shows the page rather than the PDF. It is laid out at its printed width, so fit that to the screen.
  const px = Math.ceil((p.widthMm * 96) / 25.4);
  return { uri: named.uri, html: p.html.replace("width=device-width, initial-scale=1", `width=${px}`), pages: p.pageCount };
}
