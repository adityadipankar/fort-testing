import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { describeSync } from "../lib/labels";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, opacity, radius, shadow, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";

/** Whether changes are synced to RiggStudio, as words (see describeSync) and a colour. */
export function useSyncStatus() {
  const store = useStoreApi();
  const sync = useStore((s) => s.sync);
  const pending = useStore(() => store.pendingCount());
  const tone = sync.state === "error" ? colors.danger : sync.state === "offline" || pending ? colors.warning : colors.brand;
  const words = describeSync({ state: sync.state, pending, lastSyncedAt: sync.lastSyncedAt });
  /**
   * Work is not on RiggStudio yet (waiting, offline or syncing) or the last
   * sync failed. Offline with nothing waiting is not news: all is synced.
   */
  const attention = pending > 0 || sync.state === "error";
  return { label: words.pill, short: words.short, title: words.title, detail: words.detail, action: words.action, tone, attention, pending, failed: sync.state === "error", syncing: sync.state === "syncing", offline: sync.state === "offline" };
}

/**
 * The top-right "Not synced · Sync" button on every Rigg Survey screen. It
 * shows only while work is on this phone and not on RiggStudio yet (or the
 * last sync failed), and disappears once everything has synced. Tap syncs
 * now; long press says why. `floating` gives it a card background and shadow
 * for the sketch canvas; `compact` shows only the round sync icon with a dot.
 */
export function SyncBadge({ floating = false, compact = false }: { floating?: boolean; compact?: boolean }) {
  const store = useStoreApi();
  const s = useSyncStatus();
  if (!s.attention) return null;
  const verb = s.syncing ? "" : s.failed ? "Retry" : "Sync";
  const a11y = s.syncing ? "Syncing" : `${[s.short, s.title, s.detail].filter(Boolean).join(". ")}. Sync now`;
  const press = () => void store.sync();
  const why = () => Alert.alert(s.title, s.detail || undefined);
  if (compact) {
    return (
      <Pressable onPress={press} onLongPress={why} disabled={s.syncing} hitSlop={space[3]} style={({ pressed }) => [st.round, floating && st.floating, (pressed || s.syncing) && { opacity: opacity.muted }]} accessibilityRole="button" accessibilityLabel={a11y}>
        <Icon name="sync" size={size["icon-md"]} color={s.failed ? colors.danger : colors.text} />
        <View style={[st.roundDot, { backgroundColor: s.tone }]} />
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={press}
      onLongPress={why}
      disabled={s.syncing}
      hitSlop={space[2]}
      style={({ pressed }) => [st.badge, floating && st.floating, pressed && { opacity: opacity.muted }]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      <View style={[st.dot, { backgroundColor: s.tone }]} />
      <Text style={st.text} numberOfLines={1}>
        {s.short}
      </Text>
      {s.syncing ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : (
        <>
          <View style={st.divider} />
          <Icon name="sync" size={size["icon-sm"]} color={s.failed ? colors.danger : colors.brand} />
          <Text style={[st.verb, s.failed && { color: colors.danger }]}>{verb}</Text>
        </>
      )}
    </Pressable>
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
  badge: { flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[4], height: size["control-md"], borderRadius: radius.full, backgroundColor: colors.surface },
  floating: { backgroundColor: colors.surface, ...shadow },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  text: { fontSize: type.caption, color: colors.textMuted },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", marginVertical: space[2], marginHorizontal: space[1], backgroundColor: colors.border },
  verb: { fontSize: type.caption, fontWeight: weight.semibold, color: colors.brand },
  roundDot: { position: "absolute", top: space[2], right: space[2], width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  done: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"] },
  doneText: { fontSize: type.subhead, color: colors.textMuted },
  round: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: space[1], right: space[1], minWidth: size["status-dot"] * 2, height: size["status-dot"] * 2, paddingHorizontal: space[1], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: type.micro, fontWeight: weight.semibold, color: colors.onBrand },
}));
