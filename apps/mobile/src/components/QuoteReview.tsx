import { addQuoteLine, dependsOnLine, editQuoteLine, formatMoney, quoteLineForLibrary, quoteLines, removeQuoteLine, suppliedText, teamTiers, type Money, type QuoteEdit, type QuoteLine, type RoomDesign } from "@signal/core";
import type { Option } from "@signal/client";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useInsets } from "../lib/layout";
import { priceText, problem, readPrice, readQuantity, type Draft } from "../lib/quickProposal";
import { newId, useStoreApi } from "../lib/StoreContext";
import { showToast } from "../lib/toast";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../theme";
import { Icon } from "./Icon";
import { SwipeRow } from "./SwipeRow";
import { Button, Field, Input, Sheet } from "./ui";

/** How long after the last change the list is sent to the server. */
const SAVE_MS = 1500;
const GROUPS: { kind: QuoteLine["kind"]; label: string }[] = [
  { kind: "device", label: "Equipment" },
  { kind: "cable", label: "Cables" },
  { kind: "labour", label: "Labour" },
  { kind: "extra", label: "Other" },
];

const unitOf = (l: Pick<QuoteLine, "unit">) => (l.unit === "meter" ? " m" : l.unit === "hour" ? " h" : "");

/** The list before it goes out: tap a line to change it, slide it to remove it. Changes go into the flowmap and its BOM. */
export function QuoteReview({
  option,
  draft,
  tier,
  onTier,
  stale,
  onUpdate,
  onPreview,
}: {
  option: Option;
  draft: Draft;
  tier: string;
  onTier: (tier: string) => void;
  /** The sketch changed since the list was made. */
  stale: boolean;
  onUpdate: () => void;
  onPreview: () => void;
}) {
  const insets = useInsets();
  const store = useStoreApi();
  const { design, pricing } = option;
  const list = useMemo(() => quoteLines(design, tier, pricing), [design, tier, pricing]);
  const [editing, setEditing] = useState<QuoteLine | "new" | null>(null);
  const currency = pricing?.currency ?? list.total?.currency ?? "USD";
  const tiers = teamTiers(pricing).filter((t) => draft.tiers.includes(t.id));

  // Kept on the phone at once, and sent a moment after the last change.
  const change = (next: RoomDesign) => store.updateOptionDesign(option.id, next);
  useEffect(() => {
    if (!store.getState().options[option.id]?.dirty) return;
    const t = setTimeout(() => void store.saveOption(option.id).catch(() => {}), SAVE_MS);
    return () => clearTimeout(t);
  }, [store, option.id, design]);

  const remove = (line: QuoteLine) => {
    const go = () => {
      setEditing(null);
      change(removeQuoteLine(design, line, pricing));
    };
    const needs = dependsOnLine(design, line);
    if (!needs.length) return go();
    Alert.alert(`Remove ${line.name}?`, `These connect through it and won't work without it: ${needs.join(", ")}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: go },
    ]);
  };

  const save = async (v: { edit: Required<QuoteEdit>; toLibrary: boolean }) => {
    const line = editing;
    setEditing(null);
    if (line === "new") return change(addQuoteLine(design, { id: newId("bi"), name: v.edit.name, quantity: v.edit.quantity, unitPrice: v.edit.unitPrice }));
    if (!line) return;
    // Looked at and left alone, a line stays our estimate.
    const { edit } = v;
    const changed = edit.name !== line.name || edit.brand !== line.brand || edit.model !== line.model || edit.quantity !== line.quantity || edit.unitPrice.amount !== line.unitPrice.amount;
    if (changed) change(editQuoteLine(design, line, edit, pricing));
    if (!v.toLibrary) return;
    try {
      const library = await store.api().library();
      // Whatever was changed while the library was fetched stays.
      const now = store.getState().options[option.id]!.option.design;
      const out = quoteLineForLibrary(now, line, tier, library.find((p) => p.id === line.productId), () => newId("lib"));
      if (!out) return;
      // The library page's own save: the other one leaves the tier as it was.
      await store.api().saveLibraryItems([out.item]);
      const latest = store.getState().options[option.id]!.option.design;
      change(latest === now ? out.design : (quoteLineForLibrary(latest, line, tier, undefined, () => out.item.id)?.design ?? latest));
      showToast("Saved to your team catalog");
    } catch (e) {
      Alert.alert("Couldn't save it to your team catalog", problem(e));
    }
  };

  const unpriced = list.lines.filter((l) => l.unpriced).length;
  const preview = () => {
    if (!unpriced) return onPreview();
    Alert.alert(unpriced === 1 ? "One item has no price" : `${unpriced} items have no price`, unpriced === 1 ? "It's left out of the total." : "They're left out of the total.", [
      { text: "Add prices", style: "cancel" },
      { text: "Preview anyway", onPress: onPreview },
    ]);
  };

  return (
    <>
      {tiers.length > 1 && (
        <View style={st.tabs} accessibilityRole="tablist">
          {tiers.map((t) => (
            <Pressable key={t.id} onPress={() => onTier(t.id)} style={[st.tab, t.id === tier && st.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: t.id === tier }}>
              <Text style={[st.tabText, t.id === tier && { color: colors.text }]}>{t.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingTop: space[4], paddingBottom: space[7] }}>
        {stale && (
          <View style={st.notice}>
            <Text style={st.noticeText}>The sketch changed after this list was made.</Text>
            <Pressable onPress={onUpdate} hitSlop={space[3]} accessibilityRole="button">
              <Text style={st.link}>Update</Text>
            </Pressable>
          </View>
        )}
        {draft.sent && (
          <View style={st.notice}>
            <Text style={st.noticeText}>Your client has the link, so changes here show there too.</Text>
          </View>
        )}
        {GROUPS.map(({ kind, label }) => {
          const lines = list.lines.filter((l) => l.kind === kind);
          if (!lines.length) return null;
          return (
            <View key={kind}>
              <Text style={st.section} accessibilityRole="header">{label}</Text>
              <View style={st.group}>
                {lines.map((l, i) => (
                  <View key={l.key} style={i > 0 && st.divided}>
                    <SwipeRow label={[l.name, `${l.quantity}${unitOf(l)}`, l.suppliedBy ? suppliedText(l) : l.unpriced ? "no price" : formatMoney(l.total), l.assumed && "assumed", l.estimated && "estimated"].filter(Boolean).join(", ")} onPress={() => l.canEdit && setEditing(l)} onRemove={() => remove(l)}>
                      <View style={{ flex: 1 }}>
                        <Text style={st.name}>{l.name}</Text>
                        <Text style={st.sub}>
                          {[l.brand || l.model ? [l.brand, l.model].filter(Boolean).join(" ") : "", l.suppliedBy ? `${l.quantity}${unitOf(l)} · ${suppliedText(l)}` : l.unpriced ? `${l.quantity}${unitOf(l)}` : `${l.quantity}${unitOf(l)} × ${formatMoney(l.unitPrice)}`].filter(Boolean).join(" · ")}
                        </Text>
                        {(l.assumed || l.estimated) && (
                          <Text style={st.mark}>{[l.assumed ? "Assumed" : "", l.estimated ? "Estimated" : ""].filter(Boolean).join(" · ")}</Text>
                        )}
                      </View>
                      <Text style={l.unpriced ? st.addPrice : st.amount}>{l.suppliedBy ? "—" : l.unpriced ? "Add a price" : formatMoney(l.total)}</Text>
                    </SwipeRow>
                  </View>
                ))}
              </View>
            </View>
          );
        })}
        <Pressable onPress={() => setEditing("new")} style={st.add} accessibilityRole="button">
          <Icon name="plus" size={size["icon-sm"]} color={colors.brand} />
          <Text style={st.link}>Add a line</Text>
        </Pressable>
      </ScrollView>
      <View style={[st.footer, { paddingBottom: insets.bottom + space[4] }]}>
        <View style={st.footRow}>
          <View style={{ flex: 1 }} accessible>
            <Text style={st.totalLabel}>{list.taxes.length ? "Budget estimate incl. tax" : "Budget estimate"}</Text>
            <Text style={st.total} numberOfLines={1} adjustsFontSizeToFit>{list.total ? formatMoney(list.total) : "Mixed currencies"}</Text>
          </View>
          <Button label="Preview" onPress={preview} disabled={!list.lines.length} />
        </View>
      </View>
      <LineSheet line={editing} currency={currency} onClose={() => setEditing(null)} onSave={(v) => void save(v)} onRemove={remove} />
    </>
  );
}

function LineSheet({
  line,
  currency,
  onClose,
  onSave,
  onRemove,
}: {
  line: QuoteLine | "new" | null;
  currency: string;
  onClose: () => void;
  onSave: (v: { edit: Required<QuoteEdit>; toLibrary: boolean }) => void;
  onRemove: (line: QuoteLine) => void;
}) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [count, setCount] = useState("");
  const [price, setPrice] = useState("");
  const [toLibrary, setToLibrary] = useState(false);
  // Reset the form each time the sheet opens (adjusting state during render).
  const [openedFor, setOpenedFor] = useState<QuoteLine | "new" | null>(null);
  // What the sheet shows while it slides away.
  const [shown, setShown] = useState<QuoteLine | "new" | null>(null);
  if (line !== openedFor) {
    setOpenedFor(line);
    if (line) {
      const l = line === "new" ? null : line;
      setShown(line);
      setName(l?.name ?? "");
      setBrand(l?.brand ?? "");
      setModel(l?.model ?? "");
      setCount(String(l?.quantity ?? 1));
      setPrice(l ? priceText(l.unitPrice) : "");
      setToLibrary(false);
    }
  }
  const l = shown === "new" ? null : shown;
  const product = !!l?.productId;
  const quantity = readQuantity(count);
  // Left as it was opened, the price keeps every cent it had.
  const typed: Money | null = l && price === priceText(l.unitPrice) ? l.unitPrice : readPrice(price, currency);
  const total = quantity !== null && typed ? { ...typed, amount: Math.round(typed.amount * quantity) } : null;
  const save = () => {
    if (quantity === null) return Alert.alert("Check the quantity", "Type a number above zero.");
    if (!typed) return Alert.alert("Check the price", "Type a number, like 1600 or 8.50.");
    onSave({ edit: { name: name.trim(), brand, model, quantity, unitPrice: typed }, toLibrary });
  };
  return (
    <Sheet
      visible={line !== null}
      title={l ? "Edit line" : "Add a line"}
      onClose={onClose}
      footer={
        <>
          {l ? <Button label="Remove" kind="secondary" onPress={() => onRemove(l)} style={{ flex: 1 }} /> : <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />}
          <Button label={l ? "Save" : "Add"} onPress={save} disabled={!name.trim()} style={{ flex: 1 }} />
        </>
      }
    >
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="e.g. Shipping" autoFocus={!l} />
      </Field>
      {product && (
        <View style={{ flexDirection: "row", gap: space[3] }}>
          <Field label="Brand">
            <Input value={brand} onChangeText={setBrand} placeholder="Optional" autoCorrect={false} />
          </Field>
          <Field label="Model">
            <Input value={model} onChangeText={setModel} placeholder="Optional" autoCorrect={false} autoCapitalize="characters" />
          </Field>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Field label={l?.unit === "meter" ? "Length (m)" : "Quantity"}>
          {l && !l.canCount ? (
            <Text style={st.fixed}>{l.quantity}</Text>
          ) : (
            <Input value={count} onChangeText={setCount} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel="Quantity" />
          )}
        </Field>
        <Field label={l?.unit === "meter" ? `Price per metre (${currency})` : `Price each (${currency})`}>
          <Input value={price} onChangeText={setPrice} keyboardType="decimal-pad" selectTextOnFocus placeholder="0" accessibilityLabel="Price" />
        </Field>
      </View>
      <View style={st.lineTotal}>
        <Text style={st.sub}>Total</Text>
        <Text style={st.amount}>{total ? formatMoney(total) : ""}</Text>
      </View>
      {product && (
        <Pressable onPress={() => setToLibrary(!toLibrary)} style={st.check} accessibilityRole="checkbox" accessibilityState={{ checked: toLibrary }}>
          <View style={[st.box, toLibrary && st.boxOn]}>{toLibrary && <Icon name="check" size={size["icon-sm"]} color={colors.onBrand} strokeWidth={2.4} />}</View>
          <Text style={st.checkText}>Save to team catalog</Text>
        </Pressable>
      )}
    </Sheet>
  );
}

const st = themed(() => StyleSheet.create({
  tabs: { ...column, flexDirection: "row", alignSelf: "center", width: "auto", marginHorizontal: space[5], backgroundColor: colors.surfaceSubtle, borderRadius: radius.lg, padding: space[1] },
  tab: { flex: 1, paddingVertical: space[3], paddingHorizontal: space[4], alignItems: "center", borderRadius: radius.md },
  tabOn: { backgroundColor: colors.segmentOn },
  tabText: { fontFamily: sans, fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted },
  notice: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.warningSoft, borderRadius: radius.lg, padding: space[4], marginBottom: space[3] },
  noticeText: { flex: 1, fontFamily: sans, fontSize: type.footnote, lineHeight: type.footnote * 1.4, color: colors.text },
  section: { fontFamily: sans, fontSize: type.footnote, fontWeight: weight.semibold, color: colors.textMuted, marginTop: space[4], marginBottom: space[3] },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden" },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  name: { fontFamily: sans, fontSize: type.subhead, fontWeight: weight.medium, color: colors.text },
  sub: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted, marginTop: space[1], fontVariant: ["tabular-nums"] },
  mark: { fontFamily: sans, fontSize: type.caption, color: colors.warning, marginTop: space[1] },
  amount: { fontFamily: sans, fontSize: type.subhead, color: colors.text, fontVariant: ["tabular-nums"] },
  addPrice: { fontFamily: sans, fontSize: type.subhead, color: colors.brand },
  add: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size["control-xl"], marginTop: space[3], paddingHorizontal: space[4] },
  link: { fontFamily: sans, fontSize: type.subhead, color: colors.brand },
  footer: { paddingHorizontal: space[5], paddingTop: space[4], backgroundColor: colors.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footRow: { ...column, flexDirection: "row", alignItems: "center", gap: space[4] },
  totalLabel: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted },
  total: { fontFamily: sans, fontSize: type.title3, fontWeight: weight.semibold, color: colors.text, fontVariant: ["tabular-nums"] },
  fixed: { fontFamily: sans, fontSize: type.subhead, color: colors.text, paddingVertical: space[4] },
  lineTotal: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space[5] },
  check: { flexDirection: "row", alignItems: "center", gap: space[4], minHeight: size["control-xl"], marginTop: space[3] },
  checkText: { fontFamily: sans, fontSize: type.subhead, color: colors.text },
  box: { width: size["icon-md"] + space[1], height: size["icon-md"] + space[1], borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
}));
