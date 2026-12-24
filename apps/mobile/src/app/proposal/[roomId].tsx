import { DEFAULT_ROOM_TYPE, MAX_SHOWN_TIERS, ROOM_TYPES, formatMoney, leadTier, teamTiers, type RoomType } from "@signal/core";
import { ApiError, type QuickProposal } from "@signal/client";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../../components/Icon";
import { ProposalPreview } from "../../components/ProposalPreview";
import { QuoteReview } from "../../components/QuoteReview";
import { Button, Field, Select } from "../../components/ui";
import { useInsets } from "../../lib/layout";
import { changeTiers, createFromSketch, phonePaper, problem, sendSketch, sketchChanged, type Draft } from "../../lib/quickProposal";
import { useStore, useStoreApi } from "../../lib/StoreContext";
import { useTheme } from "../../lib/ThemeContext";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../../theme";

type Step = "setup" | "review" | "preview";
type Offer = Pick<QuickProposal, "drawn" | "tiers">;

/**
 * A budget proposal straight from the sketch: say what kind of room it is and which budgets to
 * show, check the list, look at the PDF, send it. Nothing reaches the client before Send, and
 * every step goes back to the one before.
 */
export default function ProposalScreen() {
  useTheme();
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const insets = useInsets();
  const store = useStoreApi();
  const room = useStore((s) => s.rooms[roomId]);
  const draft = useStore((s) => s.drafts[roomId]) as Draft | undefined;
  const option = useStore((s) => (draft ? s.options[draft.optionId]?.option : undefined));
  // A list that was started is gone on with; one that was sent is offered, next to making a new one.
  const [step, setStep] = useState<Step>(draft && !draft.sent && option ? "review" : "setup");
  const [tier, setTier] = useState<string | null>(null);

  const back = useCallback(() => {
    if (step === "preview") setStep("review");
    else if (step === "review") setStep("setup");
    else if (router.canGoBack()) router.back();
    else router.replace(`/room/${roomId}`);
  }, [step, roomId]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => (back(), true));
    return () => sub.remove();
  }, [back]);

  const title = step === "setup" ? "Create proposal" : step === "review" ? "Check the list" : "Preview";
  const lead = draft ? leadTier({ budgetTiers: { show: true, shown: draft.tiers } }) : null;
  const shownTier = tier && draft?.tiers.includes(tier) ? tier : lead;
  const subtitle = room ? [room.meta.name, store.projectName(room.meta.projectId)].filter(Boolean).join(" · ") : "";

  let body: ReactNode;
  if (!room) body = <Text style={st.muted}>This room isn{"'"}t on this device yet. Sync and try again.</Text>;
  else if (step === "setup" || !draft || !option || !shownTier)
    body = <Setup key={roomId} roomId={roomId} draft={option && draft} onReady={() => (setTier(null), setStep("review"))} />;
  else if (step === "review")
    body = (
      <QuoteReview
        option={option}
        draft={draft}
        tier={shownTier}
        onTier={setTier}
        stale={!draft.sent && sketchChanged(store, roomId, draft)}
        onUpdate={() => setStep("setup")}
        onPreview={() => setStep("preview")}
      />
    );
  else body = <ProposalPreview roomId={roomId} draft={draft} name={room.meta.name} onChange={() => setStep("review")} />;

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      {/* Swiping back leaves the screen, so it is only for the first step. */}
      <Stack.Screen options={{ gestureEnabled: step === "setup" }} />
      <View style={st.nav}>
        <Pressable onPress={back} style={st.navBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="back" size={size["icon-md"]} color={colors.brand} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={st.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
          {subtitle ? <Text style={st.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <View style={st.navBtn} />
      </View>
      {body}
    </View>
  );
}

function Setup({ roomId, draft, onReady }: { roomId: string; draft?: Draft; onReady: () => void }) {
  const insets = useInsets();
  const store = useStoreApi();
  const room = useStore((s) => s.rooms[roomId])!;
  const pricing = useStore((s) => (draft ? s.options[draft.optionId]?.option.pricing : undefined));
  const [roomType, setRoomType] = useState<RoomType>(draft?.roomType ?? room.meta.type ?? DEFAULT_ROOM_TYPE);
  const [found, setFound] = useState<{ roomType: RoomType; offer: Offer } | null>(null);
  const [picked, setPicked] = useState<string[] | null>(draft?.tiers.length ? draft.tiers : null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  // What it would come to, for the kind of room picked. The sketch has to be on the server first.
  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        await sendSketch(store, roomId);
        const offer = await store.api().quickProposalPreview(roomId, roomType);
        if (current) setFound({ roomType, offer });
      } catch (e) {
        if (current) setFailed(problem(e));
      }
    })();
    return () => void (current = false);
  }, [store, roomId, roomType, tries]);

  const offer = found?.roomType === roomType ? found.offer : null;
  const several = (offer?.tiers.length ?? 0) > 1;
  // Standard only until someone ticks more, so a plain quote is the default.
  const standard = offer?.tiers.find((t) => t.id === "standard") ?? offer?.tiers[0];
  const kept = offer && picked?.filter((id) => offer.tiers.some((t) => t.id === id));
  const tiers = kept?.length ? kept : standard ? [standard.id] : [];
  const toggle = (id: string) => {
    const next = tiers.includes(id) ? tiers.filter((t) => t !== id) : [...tiers, id];
    if (next.length > MAX_SHOWN_TIERS) return Alert.alert(`A proposal shows up to ${MAX_SHOWN_TIERS} tiers`, "Untick one first.");
    // In the team's order, and never none.
    if (next.length) setPicked(offer!.tiers.map((t) => t.id).filter((t) => next.includes(t)));
  };

  const make = async () => {
    setBusy(true);
    try {
      await createFromSketch(store, roomId, { roomType, tiers: several ? tiers : [], paper: phonePaper() });
      if (alive.current) onReady();
    } catch (e) {
      if (alive.current) Alert.alert("Couldn't create the proposal", problem(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const next = async () => {
    if (!draft || draft.sent) return make();
    // The same room and sketch: the list stays as it was checked, only the budgets shown change.
    if (draft.roomType === roomType && !sketchChanged(store, roomId, draft)) {
      setBusy(true);
      try {
        await changeTiers(store, roomId, draft, several ? tiers : []);
        if (alive.current) onReady();
      } catch (e) {
        // Deleted on the web meanwhile: make it again.
        if (e instanceof ApiError && e.status === 404) return make();
        if (alive.current) Alert.alert("Couldn't change the proposal", problem(e));
      } finally {
        if (alive.current) setBusy(false);
      }
      return;
    }
    Alert.alert("Work the list out again?", "It's made again from the sketch. Prices and lines you changed are replaced.", [
      { text: "Cancel", style: "cancel" },
      { text: "Work it out", onPress: () => void make() },
    ]);
  };

  return (
    <>
      <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingBottom: space[7] }}>
        {draft?.sent && (
          <Pressable onPress={onReady} style={st.sent} accessibilityRole="button" accessibilityLabel="Open the proposal you sent">
            <Icon name="phProposal" size={size["icon-md"]} color={colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={st.rowTitle}>Sent proposal</Text>
              <Text style={st.rowSub}>{teamTiers(pricing).filter((t) => draft.tiers.includes(t.id)).map((t) => t.name).join(", ") || "Budget estimate"}</Text>
            </View>
            <Text style={st.open}>Open</Text>
          </Pressable>
        )}
        <Field label="Room type">
          <Select
            title="Room type"
            value={roomType}
            options={ROOM_TYPES.map((t) => ({ value: t.id, label: t.label }))}
            onChange={(t) => {
              setFailed(null);
              setRoomType(t);
            }}
          />
        </Field>
        <Text style={st.label}>{several ? "Budgets to show the client" : "Budget estimate"}</Text>
        {failed && !offer ? (
          <View style={st.card}>
            <Text style={st.problem}>{failed}</Text>
            <Button label="Try again" kind="secondary" onPress={() => (setFailed(null), setTries((n) => n + 1))} style={{ marginTop: space[4] }} />
          </View>
        ) : !offer ? (
          <View style={[st.card, st.waiting]}>
            <ActivityIndicator color={colors.textMuted} />
            <Text style={st.rowSub}>Working out the prices…</Text>
          </View>
        ) : (
          <View style={st.group}>
            {offer.tiers.map((t, i) => {
              const on = tiers.includes(t.id);
              const total = t.total ? formatMoney(t.total) : "Not priced";
              return (
                <Pressable
                  key={t.id}
                  disabled={!several}
                  onPress={() => toggle(t.id)}
                  style={[st.tier, i > 0 && st.tierLine]}
                  accessibilityRole={several ? "checkbox" : "text"}
                  accessibilityState={several ? { checked: on } : undefined}
                  accessibilityLabel={`${several ? t.name : "Budget estimate"}, ${total}`}
                >
                  {several && <View style={[st.box, on && st.boxOn]}>{on && <Icon name="check" size={size["icon-sm"]} color={colors.onBrand} strokeWidth={2.4} />}</View>}
                  <View style={{ flex: 1, paddingVertical: space[3] }}>
                    <Text style={st.rowTitle}>{several ? t.name : "Total"}</Text>
                    {several && !!t.description && <Text style={st.rowSub}>{t.description}</Text>}
                  </View>
                  <Text style={st.amount}>{total}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {offer && !offer.drawn && <Text style={st.note}>The flowmap is drawn for meeting rooms only for now. This proposal has the sketch, the list and the total.</Text>}
      </ScrollView>
      <View style={[st.footer, { paddingBottom: insets.bottom + space[4] }]}>
        <Button label={busy ? "Working it out…" : draft?.sent ? "Create a new one" : "Continue"} disabled={!offer || busy} onPress={() => void next()} style={st.footBtn} />
      </View>
    </>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[3], minHeight: size["control-xl"], paddingVertical: space[2] },
  navBtn: { width: size["control-xl"], height: size["control-xl"], alignItems: "center", justifyContent: "center" },
  title: { textAlign: "center", fontFamily: sans, fontSize: type.headline, fontWeight: weight.semibold, color: colors.text },
  subtitle: { textAlign: "center", fontFamily: sans, fontSize: type.caption, color: colors.textMuted, marginTop: space[1] },
  muted: { fontFamily: sans, fontSize: type.subhead, color: colors.textMuted, textAlign: "center", padding: space[7] },
  label: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted, marginTop: space[6], marginBottom: space[3] },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4] },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden" },
  waiting: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size["m-button"] },
  problem: { fontFamily: sans, fontSize: type.subhead, color: colors.text, lineHeight: type.subhead * 1.4 },
  tier: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: space[4], minHeight: size["m-button"] + space[3] },
  tierLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  box: { width: size["icon-md"] + space[1], height: size["icon-md"] + space[1], borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  sent: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginTop: space[5] },
  rowTitle: { fontFamily: sans, fontSize: type.body, fontWeight: weight.medium, color: colors.text },
  rowSub: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted },
  open: { fontFamily: sans, fontSize: type.subhead, color: colors.brand },
  amount: { fontFamily: sans, fontSize: type.body, color: colors.text, fontVariant: ["tabular-nums"] },
  note: { fontFamily: sans, fontSize: type.footnote, lineHeight: type.footnote * 1.4, color: colors.textMuted, marginTop: space[4] },
  footer: { paddingHorizontal: space[5], paddingTop: space[4], backgroundColor: colors.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footBtn: { ...column },
}));
