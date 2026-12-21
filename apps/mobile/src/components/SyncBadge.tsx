import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { describeSync, pickChecking, pickNothingNew } from "../lib/labels";
import { SYNC_STRUGGLING, type Store } from "../lib/store";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, motion, opacity, radius, sans, shadow, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";

/** Whether changes are synced to RiggStudio, as words (see describeSync) and a colour. */
export function useSyncStatus() {
  const store = useStoreApi();
  const sync = useStore((s) => s.sync);
  const pending = useStore(() => store.pendingCount());
  const tone = sync.state === "error" ? colors.danger : sync.state === "offline" || pending ? colors.warning : colors.brand;
  const words = describeSync({ state: sync.state, pending, lastSyncedAt: sync.lastSyncedAt });
  /**
   * Syncing keeps happening quietly in the background; only when it keeps failing
   * (SYNC_STRUGGLING in a row, or signed out) with work not on RiggStudio does the
   * app say "Not synced" and offer Sync (Aditya, 2026-12-21).
   */
  const struggling = (sync.failures ?? 0) >= SYNC_STRUGGLING;
  const attention = struggling && (pending > 0 || sync.state === "error");
  return { label: words.pill, short: words.short, title: words.title, detail: words.detail, action: words.action, tone, attention, pending, failed: sync.state === "error", syncing: sync.state === "syncing", offline: sync.state === "offline" };
}

/** How long "All synced" stays before the bar slides away. */
const DONE_MS = motion.draw;

/**
 * The full-width "Not synced" bar across the top of every Rigg Survey screen,
 * with a "Sync changes" button at its right end. It slides in while work is
 * on this phone and not on RiggStudio yet (or the last sync failed). When the
 * sync finishes it turns green and says "All synced", then slides away.
 * Long press the words to see what is waiting. `floating` puts it over the
 * sketch canvas with a shadow; `anim` (0 hidden, 1 shown) lets a screen move
 * its own chrome down with the bar.
 */
export function SyncBar({ floating = false, anim: given }: { floating?: boolean; anim?: Animated.Value }) {
  const store = useStoreApi();
  const s = useSyncStatus();
  const [own] = useState(() => new Animated.Value(s.attention ? 1 : 0));
  const anim = given ?? own;
  const [phase, setPhase] = useState<"hidden" | "pending" | "done">(s.attention ? "pending" : "hidden");
  // Follow the sync state as it changes (adjusted during render, as React recommends):
  // waiting -> the bar; waiting then cleared -> "All synced", which then slides away.
  const [was, setWas] = useState(s.attention);
  if (s.attention !== was) {
    setWas(s.attention);
    setPhase(s.attention ? "pending" : phase === "pending" ? "done" : phase);
  }

  useEffect(() => {
    if (phase === "pending") Animated.timing(anim, { toValue: 1, duration: motion.normal, useNativeDriver: false }).start();
    if (phase !== "done") return;
    const t = setTimeout(
      () => Animated.timing(anim, { toValue: 0, duration: motion.slow, useNativeDriver: false }).start(({ finished }) => finished && setPhase("hidden")),
      DONE_MS,
    );
    return () => clearTimeout(t);
  }, [phase, anim]);

  if (phase === "hidden") return null;
  const height = anim.interpolate({ inputRange: [0, 1], outputRange: [0, size["control-lg"]] });
  const wrap = [{ height, opacity: anim, overflow: "hidden" as const }, floating && st.floating];

  if (phase === "done") {
    return (
      <Animated.View style={wrap} accessibilityLiveRegion="polite">
        <View style={[st.bar, st.barDone]}>
          <Icon name="check" size={size["icon-sm"]} color={colors.onBrand} />
          <Text style={[st.barText, { color: colors.onBrand, fontWeight: weight.semibold }]}>All synced</Text>
        </View>
      </Animated.View>
    );
  }
  const label = s.failed ? "Try again" : "Sync changes";
  const words = s.syncing ? s.short : [s.short, s.offline ? "offline" : s.title].filter(Boolean).join(" · ");
  return (
    <Animated.View style={wrap}>
      <View style={[st.bar, s.failed && st.barFailed]}>
        <View style={[st.dot, { backgroundColor: s.tone }]} />
        <Text style={st.barText} numberOfLines={1} onLongPress={() => Alert.alert(s.title, s.detail || undefined)}>
          {words}
        </Text>
        <Pressable
          onPress={() => void store.sync()}
          disabled={s.syncing}
          hitSlop={space[2]}
          style={({ pressed }) => [st.syncBtn, s.failed && { backgroundColor: colors.danger }, (pressed || s.syncing) && { opacity: opacity.muted }]}
          accessibilityRole="button"
          accessibilityLabel={s.syncing ? "Syncing" : `${[s.title, s.detail].filter(Boolean).join(". ")}. ${label}`}
        >
          {s.syncing ? <ActivityIndicator size="small" color={colors.onBrand} /> : <Icon name="sync" size={size["icon-sm"]} color={colors.onBrand} />}
          <Text style={st.syncBtnText}>{s.syncing ? "Syncing…" : label}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

/**
 * Pull to refresh for a list: the spinner (for the person's own pull only), and above the list a short,
 * friendly line while it checks RiggStudio ("Looking for anything new…", a
 * new one every couple of seconds if the check takes a while). When a pull
 * finds nothing new it says so with a little fun ("All caught up ✨") for a
 * few seconds. Put `refreshControl` on the list and `header` at its top.
 */
export function usePullSync() {
  const store = useStoreApi();
  const syncing = useStore((s) => s.sync.state === "syncing");
  const [note, setNote] = useState<string | null>(null);
  // The spinner shows only for the person's own pull. Turning it on for automatic syncs
  // (on opening a screen, coming back to the app) leaves iOS lists pushed down the page.
  const [pulling, setPulling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const onRefresh = useCallback(async () => {
    setNote(null);
    setPulling(true);
    const before = serverData(store.getState());
    await store.sync().finally(() => setPulling(false));
    const after = store.getState();
    if (after.sync.state !== "idle" || serverData(after) !== before) return;
    setNote(pickNothingNew());
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(null), motion.linger);
  }, [store]);
  return {
    refreshControl: <RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />,
    header: <SyncChecking syncing={syncing} note={note} />,
  };
}

/** What the server sent (projects, rooms, flowmaps, files), to tell whether a sync brought anything new. */
const serverData = (s: ReturnType<Store["getState"]>) => JSON.stringify([s.projects, s.shared, s.files, s.trees, s.rooms, s.options]);

function SyncChecking({ syncing, note }: { syncing: boolean; note: string | null }) {
  const [line, setLine] = useState(() => pickChecking());
  // A fresh line each time a check starts (adjusted during render, as React recommends).
  const [was, setWas] = useState(syncing);
  if (syncing !== was) {
    setWas(syncing);
    if (syncing) setLine(pickChecking(line));
  }
  useEffect(() => {
    if (!syncing) return;
    const t = setInterval(() => setLine((l) => pickChecking(l)), motion.draw);
    return () => clearInterval(t);
  }, [syncing]);
  const text = syncing ? line : note;
  if (!text) return null;
  return (
    <Text style={st.checking} accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}

/**
 * Sync status at the right end of a title (Account): a quiet "Synced" with a
 * check when all is on RiggStudio (tap shows when), or the round back-up button
 * when changes are waiting or failed (tap syncs, long press says why), with
 * the number of waiting changes on it.
 */
export function SyncStatusButton() {
  const store = useStoreApi();
  const s = useSyncStatus();
  const [showWhen, setShowWhen] = useState(false);
  useEffect(() => {
    if (!showWhen) return;
    const t = setTimeout(() => setShowWhen(false), 3000);
    return () => clearTimeout(t);
  }, [showWhen]);

  if (!s.action && !s.syncing) {
    const text = showWhen && s.detail ? `${s.title} ${s.detail}` : s.title;
    return (
      <Pressable onPress={() => setShowWhen((v) => !v)} hitSlop={space[3]} style={st.done} accessibilityRole="button" accessibilityLabel={[s.title, s.detail].filter(Boolean).join(", ")}>
        <Icon name="check" size={size["icon-sm"]} color={colors.brand} />
        <Text style={st.doneText}>{text}</Text>
      </Pressable>
    );
  }
  const tint = s.failed ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={() => void store.sync()}
      onLongPress={() => Alert.alert(s.title, s.detail || undefined)}
      disabled={s.syncing}
      hitSlop={space[3]}
      style={({ pressed }) => [st.round, (pressed || s.syncing) && { opacity: opacity.muted }]}
      accessibilityRole="button"
      accessibilityLabel={s.syncing ? "Syncing" : `${[s.title, s.detail].filter(Boolean).join(". ")}. Sync now`}
    >
      <Icon name="sync" size={size["icon-lg"]} color={tint} />
      {s.pending > 0 && !s.syncing && (
        <View style={[st.count, { backgroundColor: s.failed ? colors.danger : colors.warning }]}>
          <Text style={st.countText}>{s.pending > 99 ? "99+" : s.pending}</Text>
        </View>
      )}
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: space[3], paddingLeft: space[5], paddingRight: space[3], height: size["control-lg"], backgroundColor: colors.warningSoft },
  barFailed: { backgroundColor: colors.dangerSoft },
  barDone: { backgroundColor: colors.brand, justifyContent: "center", gap: space[2] },
  checking: { textAlign: "center", fontFamily: sans, fontSize: type.caption, color: colors.textMuted, paddingVertical: space[3] },
  floating: { ...shadow },
  barText: { flex: 1, fontFamily: sans, fontSize: type.caption, color: colors.text },
  syncBtn: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-md"], paddingHorizontal: space[4], borderRadius: radius.full, backgroundColor: colors.brand },
  syncBtnText: { fontFamily: sans, fontSize: type.caption, fontWeight: weight.semibold, color: colors.onBrand },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  text: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted },
  done: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"] },
  doneText: { fontFamily: sans, fontSize: type.subhead, color: colors.textMuted },
  round: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: space[1], right: space[1], minWidth: size["status-dot"] * 2, height: size["status-dot"] * 2, paddingHorizontal: space[1], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: sans, fontSize: type.micro, fontWeight: weight.semibold, color: colors.onBrand },
}));
