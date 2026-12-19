import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { describeSync } from "../lib/labels";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, opacity, radius, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";

/** Whether changes are synced to RiggStudio, as words (see describeSync) and a colour. */
export function useSyncStatus() {
  const store = useStoreApi();
  const sync = useStore((s) => s.sync);
  const pending = useStore(() => store.pendingCount());
  const tone = sync.state === "error" ? colors.danger : sync.state === "offline" || pending ? colors.warning : colors.brand;
  const words = describeSync({ state: sync.state, pending, lastSyncedAt: sync.lastSyncedAt });
  /** Something the surveyor should know: work not on the server yet, or a failed sync. */
  const attention = sync.state === "offline" || sync.state === "error" || pending > 0;
  return { label: words.pill, title: words.title, detail: words.detail, action: words.action, tone, attention, pending, failed: sync.state === "error", syncing: sync.state === "syncing" };
}

/**
 * Shows whether changes are on the server; tap to sync now. `quiet` hides it
 * while all is synced (or a sync is just running), so it only appears when
 * there is something to act on.
 */
export function SyncBadge({ quiet = false }: { quiet?: boolean }) {
  const store = useStoreApi();
  const { label, tone, attention } = useSyncStatus();
  if (quiet && !attention) return null;
  return (
    <Pressable onPress={() => void store.sync()} style={st.badge} accessibilityLabel={`${label}. Sync now`}>
      <View style={[st.dot, { backgroundColor: tone }]} />
      <Text style={st.text}>{label}</Text>
      <Icon name="sync" size={13} color={colors.textMuted} />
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
  badge: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], height: size["control-md"], borderRadius: radius.full, backgroundColor: colors.surface },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  text: { fontSize: type.caption, color: colors.textMuted },
  done: { flexDirection: "row", alignItems: "center", gap: space[2], height: size["control-xl"] },
  doneText: { fontSize: type.subhead, color: colors.textMuted },
  round: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: space[1], right: space[1], minWidth: size["status-dot"] * 2, height: size["status-dot"] * 2, paddingHorizontal: space[1], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: type.micro, fontWeight: weight.semibold, color: colors.onBrand },
}));
