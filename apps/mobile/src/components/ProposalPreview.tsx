import * as Sharing from "expo-sharing";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { useInsets } from "../lib/layout";
import { proposalPdf, type ProposalPdf } from "../lib/proposalPdf";
import { problem, type Draft } from "../lib/quickProposal";
import { useStoreApi } from "../lib/StoreContext";
import { colors, column, opacity, sans, size, space, themed, type, weight } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Button, Sheet } from "./ui";

/** The PDF as the client gets it, then Send: as a link, or the PDF itself. */
export function ProposalPreview({ roomId, draft, name, onChange }: { roomId: string; draft: Draft; name: string; onChange: () => void }) {
  const insets = useInsets();
  const store = useStoreApi();
  const [pdf, setPdf] = useState<ProposalPdf | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        await store.saveOption(draft.optionId);
        const made = await proposalPdf(store, draft.proposalId);
        if (current) setPdf(made);
      } catch (e) {
        if (current) setFailed(problem(e));
      }
    })();
    return () => void (current = false);
  }, [store, draft.optionId, draft.proposalId, tries]);

  const sendLink = async () => {
    setBusy(true);
    try {
      const { link } = await store.api().createProposalClientLink(draft.proposalId);
      if (!link) throw new Error("The link couldn't be made. Try again.");
      // From here the client could have it, whatever happens to the share sheet.
      store.setDraft(roomId, { ...draft, sent: true });
      const title = `${name} budget proposal`;
      await Share.share(Platform.OS === "ios" ? { url: link.url } : { message: link.url, title }, { subject: title });
    } catch (e) {
      Alert.alert("Couldn't share the link", problem(e));
    } finally {
      setBusy(false);
    }
  };
  const sendPdf = async () => {
    if (!pdf?.uri) return;
    setBusy(true);
    try {
      await Sharing.shareAsync(pdf.uri, { UTI: ".pdf", mimeType: "application/pdf", dialogTitle: `${name} budget proposal` });
    } catch (e) {
      Alert.alert("Couldn't share the PDF", problem(e));
    } finally {
      setBusy(false);
    }
  };
  // iOS won't show the share sheet while this one is still sliding away, so there it waits for it.
  const next = useRef<(() => Promise<void>) | null>(null);
  const choose = (send: () => Promise<void>) => {
    setSending(false);
    if (Platform.OS === "ios") next.current = send;
    else void send();
  };
  const afterSheet = () => {
    const send = next.current;
    next.current = null;
    if (send) void send();
  };

  return (
    <>
      <View style={st.page}>
        {pdf && (
          <WebView
            // iOS shows the PDF itself. Android's web view can't, so it gets the page the PDF was printed from.
            source={pdf.uri && Platform.OS === "ios" ? { uri: pdf.uri } : { html: pdf.html }}
            originWhitelist={["*"]}
            style={{ flex: 1, backgroundColor: colors.canvas }}
            onLoadEnd={() => setDrawn(true)}
          />
        )}
        {/* The PDF takes a moment to appear after it is made. */}
        {!(pdf && drawn) && (
          <View style={[st.waiting, pdf && StyleSheet.absoluteFill]}>
            {failed ? (
              <>
                <Text style={st.problem}>{failed}</Text>
                <Button label="Try again" kind="secondary" onPress={() => (setFailed(null), setTries((n) => n + 1))} />
              </>
            ) : (
              <>
                <ActivityIndicator color={colors.textMuted} />
                <Text style={st.muted}>Making the PDF…</Text>
              </>
            )}
          </View>
        )}
      </View>
      <View style={[st.footer, { paddingBottom: insets.bottom + space[4] }]}>
        <View style={st.footRow}>
          <Button label="Change it" kind="secondary" onPress={onChange} style={{ flex: 1 }} />
          <Button label="Send" onPress={() => setSending(true)} disabled={!pdf || busy} style={{ flex: 1 }} />
        </View>
      </View>
      <Sheet visible={sending} title="Send" onClose={() => setSending(false)} onDismiss={afterSheet}>
        <Choice icon="phLink" title="Send a link" sub="Opens in any browser, always the latest version" onPress={() => choose(sendLink)} />
        {pdf?.uri ? <Choice icon="pdf" title="Send the PDF" sub={`${pdf.pages} pages`} onPress={() => choose(sendPdf)} line /> : null}
      </Sheet>
    </>
  );
}

function Choice({ icon, title, sub, onPress, line }: { icon: IconName; title: string; sub: string; onPress: () => void; line?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.choice, line && st.choiceLine, pressed && { opacity: opacity.muted }]} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`}>
      <Icon name={icon} size={size["icon-md"]} color={colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={st.choiceTitle}>{title}</Text>
        <Text style={st.muted}>{sub}</Text>
      </View>
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  page: { flex: 1 },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[4], padding: space[7] },
  problem: { fontFamily: sans, fontSize: type.subhead, lineHeight: type.subhead * 1.4, color: colors.text, textAlign: "center" },
  muted: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted },
  footer: { paddingHorizontal: space[5], paddingTop: space[4], backgroundColor: colors.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footRow: { ...column, flexDirection: "row", gap: space[3] },
  choice: { flexDirection: "row", alignItems: "center", gap: space[4], paddingVertical: space[4] },
  choiceLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  choiceTitle: { fontFamily: sans, fontSize: type.callout, fontWeight: weight.medium, color: colors.text, marginBottom: space[1] },
}));
