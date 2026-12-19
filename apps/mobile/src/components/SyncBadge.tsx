import { Pressable, StyleSheet, Text, View } from "react-native";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors, radius, size, space, themed, type } from "../theme";
import { Icon } from "./Icon";

/** Whether changes are on the server, as a short label and a colour. */
export function useSyncStatus() {
  const store = useStoreApi();
  const sync = useStore((s) => s.sync);
  const pending = useStore(() => store.pendingCount());
  const tone = sync.state === "error" ? colors.danger : sync.state === "offline" || pending ? colors.warning : colors.brand;
  const label =
    sync.state === "syncing"
      ? "Syncing…"
      : sync.state === "offline"
        ? `Offline${pending ? ` · ${pending} to sync` : ""}`
        : sync.state === "error"
          ? "Sync failed"
          : pending
            ? `${pending} to sync`
            : "Synced";
  /** Something the surveyor should know: work not on the server yet, or a failed sync. */
  const attention = sync.state === "offline" || sync.state === "error" || pending > 0;
  return { label: sync.state === "syncing" && pending ? `${pending} to sync` : label, tone, attention };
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

const st = themed(() => StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], height: size["control-md"], borderRadius: radius.full, backgroundColor: colors.surface },
  dot: { width: size["status-dot"], height: size["status-dot"], borderRadius: radius.full },
  text: { fontSize: type.caption, color: colors.textMuted },
}));
