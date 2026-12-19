import {
  areaKindLabel,
  cableLabel,
  commentThreads,
  formatMoney,
  generateBom,
  designLookup,
  productLabel,
  productLookup,
  rackUsage,
  type Comment,
  type DeviceObject,
  type RoomDesign,
} from "@signal/core";
import { sketchSvg } from "@signal/report";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { Icon } from "../../components/Icon";
import { SyncBadge } from "../../components/SyncBadge";
import { shareSurveyPdf } from "../../lib/pdf";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { colors, mono, radius, themed } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";

type Tab = "map" | "bom" | "comments";

const STATUS_LABEL: Record<string, string> = { mapping: "Mapping", bom_review: "BOM review", approved: "Approved" };

/**
 * Read-only flowmap viewer for an option: the plan, each area's objects with
 * their products and ports, the rack, the cable runs, the BOM, and comments.
 * Comments are the only edit allowed here; they sync like any other change.
 */
export default function OptionScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const store = useStoreApi();
  const local = useStore((s) => s.options[id]);
  const catalog = useStore((s) => s.catalog);
  const userName = useStore((s) => s.settings.userName);
  const [tab, setTab] = useState<Tab>("map");
  const [focus, setFocus] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const design = local?.option.design;
  // Products kept in the design first, then the retired catalog for older designs.
  const designProducts = design?.products;
  const lookup = useMemo(() => designLookup({ products: designProducts }, productLookup(catalog)), [designProducts, catalog]);
  const bom = useMemo(() => (design ? generateBom(design, lookup) : null), [design, lookup]);
  const plan = useMemo(() => (design ? sketchSvg(design, { width: 640, height: 420 }) : ""), [design]);

  if (!local || !design || !bom) {
    return (
      <View style={[st.root, { paddingTop: insets.top + 40 }]}>
        <Text style={st.muted}>This option isn&apos;t on this device yet. Sync while online to download it.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16, alignSelf: "center" }}>
          <Text style={{ color: colors.brand, fontWeight: "600" }}>Go back</Text>
        </Pressable>
      </View>
    );
  }
  const option = local.option;
  const objRef = (objectId: string) => design.objects.find((o) => o.id === objectId)?.ref ?? "?";
  const portName = (objectId: string, portId: string) =>
    design.objects.find((o) => o.id === objectId)?.ports.find((p) => p.id === portId)?.name ?? portId;

  const addComment = () => {
    const text = draft.trim();
    if (!text) return;
    const comment: Comment = {
      id: newId("cm"),
      target: focus ? { kind: "object", objectId: focus } : { kind: "canvas", position: { x: 0, y: 0 } },
      author: userName || "Site engineer",
      text,
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    store.updateOptionDesign(id, { ...design, comments: [...design.comments, comment] });
    setDraft("");
    void store.sync();
  };

  const openComments = design.comments.filter((c) => !c.resolved && !c.parentId).length;
  const where = (t: Comment["target"]) =>
    t.kind === "object" ? ` · on ${objRef(t.objectId)}` : t.kind === "canvas" && t.pinned ? " · pinned on the map" : t.kind === "connection" ? " · on a cable" : "";

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <View style={st.nav}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Back</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <SyncBadge />
        <Pressable
          accessibilityLabel="Share PDF"
          style={st.iconBtn}
          onPress={() =>
            void shareSurveyPdf(store.getState(), option.roomId, { name: option.name, design }).then(
              () => void store.api().exported("option", option.id, "pdf", "survey-report"),
            )
          }
        >
          <Icon name="pdf" size={20} color={colors.brand} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Text style={st.title}>{option.name}</Text>
        <Text style={st.sub}>
          {STATUS_LABEL[option.status] ?? option.status} · {design.objects.length} objects · {design.connections.length} connections
          {bom.grandTotal ? ` · ${formatMoney(bom.grandTotal)}` : ""}
        </Text>
        <Text style={st.readOnly}>View only. Mapping is edited in the desktop app.</Text>
      </View>
      <View style={st.tabs}>
        {(
          [
            ["map", "Flowmap"],
            ["bom", "BOM"],
            ["comments", `Comments${openComments ? ` (${openComments})` : ""}`],
          ] as const
        ).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} style={[st.tab, tab === key && st.tabOn]}>
            <Text style={[st.tabText, tab === key && st.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
        {tab === "map" && (
          <>
            {plan ? (
              <View style={st.card}>
                <SvgXml xml={plan} width="100%" height={Math.min(width - 32, 640) * (420 / 640)} />
              </View>
            ) : null}
            {design.areas.map((area) => {
              const objs = design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
              return (
                <View key={area.id} style={{ marginTop: 16 }}>
                  <Text style={st.section}>
                    {area.name} · {areaKindLabel(area.kind)}
                  </Text>
                  {objs.length === 0 ? <Text style={st.muted}>No objects.</Text> : null}
                  {objs.map((o) => (
                    <ObjectCard key={o.id} obj={o} design={design} lookup={lookup} focused={focus === o.id} onPress={() => setFocus(focus === o.id ? null : o.id)} />
                  ))}
                </View>
              );
            })}
            {design.racks.map((rack) => {
              const usage = rackUsage(design, rack.id, lookup);
              return (
                <View key={rack.id} style={{ marginTop: 16 }}>
                  <Text style={st.section}>
                    {rack.ref} {rack.name} · {usage.usedU}/{rack.sizeU}U used
                  </Text>
                  <View style={st.card}>
                    {usage.slots.map((slot, i) => {
                      const obj = slot.objectId ? design.objects.find((o) => o.id === slot.objectId) : undefined;
                      const prevSame = i > 0 && usage.slots[i - 1]!.objectId === slot.objectId && slot.objectId;
                      if (prevSame) return null;
                      const p = obj?.productId ? lookup(obj.productId) : undefined;
                      const h = (p?.rackUnits ?? 1) as number;
                      if (slot.split) {
                        // A split unit: the left and right half-width devices side by side.
                        const half = (id?: string) => {
                          const o = id ? design.objects.find((x) => x.id === id) : undefined;
                          const hp = o?.productId ? lookup(o.productId) : undefined;
                          return o ? `${o.ref}  ${hp ? hp.model || hp.name : o.name}` : "Empty";
                        };
                        return (
                          <View key={slot.u} style={[st.slot, (slot.left || slot.right) && st.slotUsed]}>
                            <Text style={st.u}>{slot.u}</Text>
                            <Text style={[st.slotText, !slot.left && { color: colors.textFaint }]} numberOfLines={1}>
                              {half(slot.left)}
                            </Text>
                            <Text style={[st.slotText, !slot.right && { color: colors.textFaint }]} numberOfLines={1}>
                              {half(slot.right)}
                            </Text>
                          </View>
                        );
                      }
                      return (
                        <View key={slot.u} style={[st.slot, obj && st.slotUsed, obj && { minHeight: 26 * h }]}>
                          <Text style={st.u}>{obj && h > 1 ? `${slot.u}–${slot.u - h + 1}` : slot.u}</Text>
                          <Text style={[st.slotText, !obj && { color: colors.textFaint }]} numberOfLines={1}>
                            {obj ? `${obj.ref}  ${p ? productLabel(p) : obj.name}` : "Empty"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            <Text style={[st.section, { marginTop: 16 }]}>Cable runs</Text>
            <View style={st.card}>
              {design.connections.length === 0 ? <Text style={st.muted}>No connections yet.</Text> : null}
              {design.connections.map((c) => (
                <View key={c.id} style={st.conn}>
                  <Text style={st.connText}>
                    <Text style={st.mono}>{objRef(c.from.objectId)}</Text> {portName(c.from.objectId, c.from.portId)} →{" "}
                    <Text style={st.mono}>{objRef(c.to.objectId)}</Text> {portName(c.to.objectId, c.to.portId)}
                  </Text>
                  <Text style={[st.connMeta, !c.cable.productId && { color: colors.warning }]}>
                    {c.cable.productId ? cableLabel(design, c.id, lookup) : "No cable chosen"}
                    {c.cable.lengthM ? ` · ${c.cable.lengthM} m` : ""}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}

        {tab === "bom" && (
          <>
            {[...new Set(bom.lines.map((l) => l.location))].map((loc) => (
              <View key={loc} style={{ marginBottom: 16 }}>
                <Text style={st.section}>{loc}</Text>
                <View style={st.card}>
                  {bom.lines
                    .filter((l) => l.location === loc)
                    .map((l) => (
                      <View key={l.key} style={st.bomRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={st.bomName}>
                            {productLabel(l)}
                          </Text>
                          <Text style={st.connMeta}>
                            {l.quantity} {l.priceUnit === "meter" ? "m" : "×"} · {formatMoney(l.unitPrice)}
                            {l.refs.length ? ` · ${l.refs.join(", ")}` : ""}
                          </Text>
                        </View>
                        <Text style={st.bomTotal}>{formatMoney(l.total)}</Text>
                      </View>
                    ))}
                </View>
              </View>
            ))}
            <View style={[st.card, st.bomRow, { marginBottom: 16 }]}>
              <Text style={[st.bomName, { flex: 1 }]}>Grand total</Text>
              <Text style={[st.bomTotal, { fontSize: 17 }]}>{bom.grandTotal ? formatMoney(bom.grandTotal) : "Mixed currencies"}</Text>
            </View>
            {bom.gaps.length > 0 && (
              <>
                <Text style={st.section}>Not priced yet ({bom.gaps.length})</Text>
                <View style={st.card}>
                  {bom.gaps.map((g) => (
                    <Text key={g.kind + g.id} style={[st.connMeta, { color: colors.warning, paddingVertical: 4 }]}>
                      {g.label}
                    </Text>
                  ))}
                </View>
              </>
            )}
          </>
        )}

        {tab === "comments" && (
          <>
            {design.comments.length === 0 ? <Text style={st.muted}>No comments yet.</Text> : null}
            {commentThreads(design.comments).map(({ root: c, replies }) => (
              <View key={c.id} style={[st.card, { marginBottom: 8 }, c.resolved && { opacity: 0.55 }]}>
                <Text style={st.connMeta}>
                  {c.author} · {new Date(c.createdAt).toLocaleString()}
                  {where(c.target)}
                  {c.resolved ? " · resolved" : ""}
                </Text>
                <Text style={st.commentText}>{c.text}</Text>
                {replies.map((r) => (
                  <View key={r.id} style={st.reply}>
                    <Text style={st.connMeta}>
                      {r.author} · {new Date(r.createdAt).toLocaleString()}
                    </Text>
                    <Text style={st.commentText}>{r.text}</Text>
                  </View>
                ))}
                <Pressable
                  onPress={() =>
                    store.updateOptionDesign(id, {
                      ...design,
                      comments: design.comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)),
                    })
                  }
                >
                  <Text style={st.link}>{c.resolved ? "Reopen" : "Resolve"}</Text>
                </Pressable>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <View style={[st.composer, { paddingBottom: insets.bottom + 10 }]}>
        {focus ? (
          <Pressable onPress={() => setFocus(null)} style={st.target}>
            <Text style={st.targetText}>On {objRef(focus)} ✕</Text>
          </Pressable>
        ) : null}
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={focus ? "Comment on this object" : "Add a comment"}
          placeholderTextColor={colors.textFaint}
          style={st.input}
          onSubmitEditing={addComment}
          returnKeyType="send"
        />
        <Pressable onPress={addComment} style={st.send} accessibilityLabel="Send comment">
          <Icon name="send" size={18} color={colors.onBrand} />
        </Pressable>
      </View>
    </View>
  );
}

function ObjectCard({
  obj,
  design,
  lookup,
  focused,
  onPress,
}: {
  obj: DeviceObject;
  design: RoomDesign;
  lookup: ReturnType<typeof productLookup>;
  focused: boolean;
  onPress: () => void;
}) {
  const p = obj.productId ? lookup(obj.productId) : undefined;
  const connected = new Set(design.connections.flatMap((c) => [c.from, c.to]).filter((r) => r.objectId === obj.id).map((r) => r.portId));
  const comments = design.comments.filter((c) => c.target.kind === "object" && c.target.objectId === obj.id && !c.resolved && !c.parentId).length;
  return (
    <Pressable onPress={onPress} style={[st.card, { marginTop: 8 }, focused && { borderColor: colors.brand }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={[st.mono, st.ref]}>{obj.ref}</Text>
        <Text style={st.bomName}>{obj.name}</Text>
        <View style={{ flex: 1 }} />
        {comments ? <Text style={st.badge}>{comments}</Text> : null}
      </View>
      <Text style={[st.connMeta, !p && { color: colors.warning }]}>{p ? productLabel(p) : "No device chosen yet"}</Text>
      {obj.ports.length > 0 && (
        <View style={st.ports}>
          {obj.ports.map((port) => (
            <Text key={port.id} style={[st.port, connected.has(port.id) && st.portOn]}>
              {port.direction === "in" ? "▸ " : port.direction === "out" ? "◂ " : ""}
              {port.name}
            </Text>
          ))}
        </View>
      )}
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  nav: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 48, gap: 6 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, padding: 8 },
  backText: { color: colors.brand, fontSize: 16, fontWeight: "500" },
  iconBtn: { padding: 8 },
  title: { fontSize: 26, fontWeight: "700", color: colors.text },
  sub: { color: colors.textMuted, marginTop: 2 },
  readOnly: { color: colors.textFaint, fontSize: 12, marginTop: 4 },
  tabs: { flexDirection: "row", marginHorizontal: 16, backgroundColor: colors.surfaceSubtle, borderRadius: radius.m, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: radius.s },
  tabOn: { backgroundColor: colors.segmentOn },
  tabText: { color: colors.textMuted, fontWeight: "600", fontSize: 13 },
  tabTextOn: { color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.m, padding: 12, borderWidth: 1, borderColor: colors.border },
  section: { fontSize: 13, fontWeight: "700", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  muted: { color: colors.textMuted, textAlign: "center", paddingHorizontal: 24 },
  mono: { fontFamily: mono },
  ref: { color: colors.flowIcon, fontWeight: "700" },
  badge: { backgroundColor: colors.warning, color: colors.onBrand, fontSize: 11, fontWeight: "700", paddingHorizontal: 6, borderRadius: 8, overflow: "hidden" },
  ports: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 8 },
  port: { fontSize: 11, color: colors.textMuted, backgroundColor: colors.surfaceSubtle, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  portOn: { backgroundColor: colors.inkSoft, color: colors.ink },
  slot: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, minHeight: 22 },
  slotUsed: { backgroundColor: colors.brandSoft },
  u: { width: 44, fontFamily: mono, fontSize: 11, color: colors.textMuted, textAlign: "right", paddingRight: 8 },
  slotText: { flex: 1, fontSize: 12, color: colors.text },
  conn: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  connText: { color: colors.text, fontSize: 13 },
  connMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  bomRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 8 },
  bomName: { fontWeight: "600", color: colors.text },
  bomTotal: { fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
  commentText: { color: colors.text, marginTop: 4, fontSize: 15 },
  reply: { marginTop: 10, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.border },
  link: { color: colors.brand, fontWeight: "600", marginTop: 6 },
  composer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  target: { backgroundColor: colors.brandSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  targetText: { color: colors.brand, fontWeight: "600", fontSize: 12 },
  input: { flex: 1, backgroundColor: colors.canvas, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10, color: colors.text },
  send: { backgroundColor: colors.brand, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
}));
