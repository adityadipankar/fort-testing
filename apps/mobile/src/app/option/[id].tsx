import {
  areaKindLabel,
  cableLabel,
  commentThreads,
  formatMoney,
  taxLabel,
  generateBom,
  designLookup,
  productLabel,
  productLookup,
  rackUsage,
  designLoads,
  formatLoad,
  type LoadTotals,
  type Comment,
  type DeviceObject,
  type RoomDesign,
  looseObjects,
} from "@signal/core";
import { sketchSvg } from "@signal/report";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { Icon } from "../../components/Icon";
import { SyncBar } from "../../components/SyncBadge";
import { shareSurveyPdf } from "../../lib/pdf";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { colors, mono, opacity, radius, sans, size, space, themed, tracking, type, weight } from "../../theme";

/** Drawing viewport of the plan preview (SVG units, scaled to fit). */
// ramp-exempt: SVG drawing units, not a style.
const PLAN_VIEWPORT = { width: 640, height: 420 } as const;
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
  // Recent, as on the dashboard: this flowmap moves to the top.
  useEffect(() => { store.opened("option", id); }, [store, id]);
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
  // The project's currency and taxes, as the server sent them with the flowmap.
  const pricing = local?.option.pricing;
  const bom = useMemo(() => (design ? generateBom(design, lookup, pricing) : null), [design, lookup, pricing]);
  const loads = useMemo(() => (design ? designLoads(design, lookup) : null), [design, lookup]);
  const plan = useMemo(() => (design ? sketchSvg(design, PLAN_VIEWPORT) : ""), [design]);

  if (!local || !design || !bom) {
    return (
      <View style={[st.root, { paddingTop: insets.top + 40 }]}>
        <Text style={st.muted}>This option isn&apos;t on this device yet. Sync while online to download it.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: space[5], alignSelf: "center" }}>
          <Text style={{ color: colors.brand, fontWeight: weight.semibold }}>Go back</Text>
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
      <SyncBar />
      <View style={st.nav}>
        <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back">
          <Icon name="back" size={18} color={colors.brand} />
          <Text style={st.backText}>Back</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityLabel="Share PDF"
          style={st.iconBtn}
          onPress={() =>
            void shareSurveyPdf(store.getState(), option.roomId, { name: option.name, design, pricing }).then(
              () => void store.api().exported("option", option.id, "pdf", "survey-report"),
            )
          }
        >
          <Icon name="pdf" size={20} color={colors.brand} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: space[5], paddingBottom: space[3] }}>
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

      <ScrollView contentContainerStyle={{ padding: space[5], paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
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
                <View key={area.id} style={{ marginTop: space[5] }}>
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
            {looseObjects(design).length > 0 ? (
              <View style={{ marginTop: space[5] }}>
                <Text style={st.section}>Room (no area)</Text>
                {looseObjects(design).map((o) => (
                  <ObjectCard key={o.id} obj={o} design={design} lookup={lookup} focused={focus === o.id} onPress={() => setFocus(focus === o.id ? null : o.id)} />
                ))}
              </View>
            ) : null}
            {design.racks.map((rack) => {
              const usage = rackUsage(design, rack.id, lookup);
              const l = loads?.racks.find((r) => r.rackId === rack.id);
              return (
                <View key={rack.id} style={{ marginTop: space[5] }}>
                  <Text style={st.section}>
                    {rack.ref} {rack.name} · {usage.usedU}/{rack.sizeU}U used
                  </Text>
                  {l ? <Text style={st.muted}>{loadLine(l)}</Text> : null}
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
            {loads && loads.room.devices > 0 ? (
              <View style={{ marginTop: space[5] }}>
                <Text style={st.section}>Room totals</Text>
                <Text style={st.muted}>
                  {loads.room.totalU ? `${loads.room.usedU}/${loads.room.totalU}U racked · ` : ""}
                  {loadLine(loads.room)}
                </Text>
              </View>
            ) : null}
            <Text style={[st.section, { marginTop: space[5] }]}>Cable runs</Text>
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
              <View key={loc} style={{ marginBottom: space[5] }}>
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
                            {l.quantity} {l.priceUnit === "meter" ? "m" : l.priceUnit === "hour" ? "h" : "×"} · {formatMoney(l.unitPrice)}
                            {l.refs.length ? ` · ${l.refs.join(", ")}` : ""}
                          </Text>
                        </View>
                        <Text style={st.bomTotal}>{formatMoney(l.total)}</Text>
                      </View>
                    ))}
                </View>
              </View>
            ))}
            {bom.subtotal && bom.taxes.length > 0 && (
              <View style={[st.card, { marginBottom: space[3] }]}>
                {[{ label: "Subtotal", m: bom.subtotal }, ...bom.taxes.map((t) => ({ label: taxLabel(t), m: t.amount }))].map((r) => (
                  <View key={r.label} style={st.bomRow}>
                    <Text style={[st.connMeta, { flex: 1 }]}>{r.label}</Text>
                    <Text style={st.bomTotal}>{formatMoney(r.m)}</Text>
                  </View>
                ))}
              </View>
            )}
            <View style={[st.card, st.bomRow, { marginBottom: space[5] }]}>
              <Text style={[st.bomName, { flex: 1 }]}>{bom.taxes.length ? "Grand total incl. tax" : "Grand total"}</Text>
              <Text style={[st.bomTotal, { fontFamily: sans, fontSize: type.body }]}>{bom.grandTotal ? formatMoney(bom.grandTotal) : "Mixed currencies"}</Text>
            </View>
            {bom.gaps.length > 0 && (
              <>
                <Text style={st.section}>Not priced yet ({bom.gaps.length})</Text>
                <View style={st.card}>
                  {bom.gaps.map((g) => (
                    <Text key={g.kind + g.id} style={[st.connMeta, { color: colors.warning, paddingVertical: space[2] }]}>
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
              <View key={c.id} style={[st.card, { marginBottom: space[3] }, c.resolved && { opacity: opacity.muted }]}>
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

/** "450 W · 1,535 BTU/h · 26.5 kg · PoE 39/30 W" for a rack or the room. */
function loadLine(t: LoadTotals): string {
  const poe = t.poeBudgetW || t.poeDrawW ? ` · PoE ${Math.round(t.poeDrawW)}/${Math.round(t.poeBudgetW)} W` : "";
  return `${formatLoad(t.powerW, "W")} · ${formatLoad(t.heatBtuH, "BTU/h")} · ${formatLoad(t.weightKg, "kg")}${poe}`;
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
    <Pressable onPress={onPress} style={[st.card, { marginTop: space[3] }, focused && { borderColor: colors.brand }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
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
  nav: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[3], height: space[10], gap: space[3] },
  back: { flexDirection: "row", alignItems: "center", gap: space[2], padding: space[3] },
  backText: { color: colors.brand, fontFamily: sans, fontSize: type.callout, fontWeight: weight.medium },
  iconBtn: { padding: space[3] },
  title: { fontFamily: sans, fontSize: type.large, fontWeight: weight.bold, color: colors.text },
  sub: { color: colors.textMuted, marginTop: space[1] },
  readOnly: { color: colors.textFaint, fontFamily: sans, fontSize: type.caption, marginTop: space[2] },
  tabs: { flexDirection: "row", marginHorizontal: space[5], backgroundColor: colors.surfaceSubtle, borderRadius: radius.lg, padding: 3 },
  tab: { flex: 1, paddingVertical: space[3], alignItems: "center", borderRadius: radius.md },
  tabOn: { backgroundColor: colors.segmentOn },
  tabText: { color: colors.textMuted, fontWeight: weight.semibold, fontFamily: sans, fontSize: type.footnote },
  tabTextOn: { color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], borderWidth: 1, borderColor: colors.border },
  section: { fontFamily: sans, fontSize: type.footnote, fontWeight: weight.bold, color: colors.textMuted, textTransform: "uppercase", letterSpacing: tracking.wide, marginBottom: space[2] },
  muted: { color: colors.textMuted, textAlign: "center", paddingHorizontal: space[7] },
  mono: { fontFamily: mono },
  ref: { color: colors.flowIcon, fontWeight: weight.bold },
  badge: { backgroundColor: colors.warning, color: colors.onBrand, fontFamily: sans, fontSize: type.caption2, fontWeight: weight.bold, paddingHorizontal: space[2], borderRadius: radius.md, overflow: "hidden" },
  ports: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[3] },
  port: { fontFamily: sans, fontSize: type.caption2, color: colors.textMuted, backgroundColor: colors.surfaceSubtle, paddingHorizontal: space[2], paddingVertical: space[1], borderRadius: radius.sm, overflow: "hidden" },
  portOn: { backgroundColor: colors.inkSoft, color: colors.ink },
  slot: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, minHeight: size["m-slot"] },
  slotUsed: { backgroundColor: colors.brandSoft },
  u: { width: size["control-xl"], fontFamily: mono, fontSize: type.caption2, color: colors.textMuted, textAlign: "right", paddingRight: space[3] },
  slotText: { flex: 1, fontFamily: sans, fontSize: type.caption, color: colors.text },
  conn: { paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  connText: { color: colors.text, fontFamily: sans, fontSize: type.footnote },
  connMeta: { color: colors.textMuted, fontFamily: sans, fontSize: type.caption, marginTop: space[1] },
  bomRow: { flexDirection: "row", alignItems: "center", paddingVertical: space[3], gap: space[3] },
  bomName: { fontWeight: weight.semibold, color: colors.text },
  bomTotal: { fontWeight: weight.bold, color: colors.text, fontVariant: ["tabular-nums"] },
  commentText: { color: colors.text, marginTop: space[2], fontFamily: sans, fontSize: type.subhead },
  reply: { marginTop: space[3], paddingLeft: space[4], borderLeftWidth: 2, borderLeftColor: colors.border },
  link: { color: colors.brand, fontWeight: weight.semibold, marginTop: space[3] },
  composer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[4],
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  target: { backgroundColor: colors.brandSoft, borderRadius: radius.full, paddingHorizontal: space[4], paddingVertical: space[3] },
  targetText: { color: colors.brand, fontWeight: weight.semibold, fontFamily: sans, fontSize: type.caption },
  input: { flex: 1, backgroundColor: colors.canvas, borderRadius: radius.full, paddingHorizontal: space[4], paddingVertical: space[4], color: colors.text },
  send: { backgroundColor: colors.brand, width: size["m-send"], height: size["m-send"], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
}));
