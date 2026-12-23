import { useEffect, useState, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ModalProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { colors, mono, opacity, radius, sans, shadow, size, space, themed, tracking, type, weight } from "../theme";
import { isPad } from "../lib/device";
import { useInsets, useLayout } from "../lib/layout";
import { FormScroll } from "./FormScroll";
import { Icon, type IconName } from "./Icon";

export function CircleButton({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.circle, pressed && s.pressed]}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

export function ContextPill({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.pill}>
      <Icon name={icon} size={14} color={colors.textMuted} />
      <Text style={s.pillText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A sheet is its own window on iOS, so it has to be told which ways it may turn: with the iPad, never on a phone. */
const ORIENTATIONS: ModalProps["supportedOrientations"] = isPad ? ["portrait", "portrait-upside-down", "landscape-left", "landscape-right"] : ["portrait"];

/** A sheet with less height than this above the keyboard (an iPad mini in landscape) scrolls its buttons with the form, to leave room to type. */
const SHORT = 420;

function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const subs = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true)),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  return open;
}

/** The part of the screen a sheet leaves clear: above `top` (a bottom sheet) or left of `left` (a side card). */
export type Clear = { top: number } | { left: number };

/**
 * A sheet built on Modal, with a title and close button. On a phone it rises from the bottom, with
 * a grab bar. In a wide window (an iPad) it is a dialog in the middle, or with `beside` a card down
 * the right side, so the drawing it is about stays in view on the left.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  header,
  maxHeight = "88%",
  beside = false,
  onClear,
  onDismiss,
}: {
  visible: boolean;
  title?: string;
  header?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxHeight?: `${number}%` | number;
  beside?: boolean;
  /** What the sheet leaves clear once laid out (again when the keyboard moves it), so a screen can keep its content there. */
  onClear?: (c: Clear) => void;
  /** After the sheet has finished closing (iOS): the moment another screen, such as the photo picker, can be shown. */
  onDismiss?: () => void;
}) {
  const { wide } = useLayout();
  const insets = useInsets();
  const typing = useKeyboardOpen();
  const [area, setArea] = useState(Infinity);
  const short = typing && area < SHORT;
  // The keyboard covers the home indicator, so there is nothing to keep clear of while it is up.
  const bottom = typing ? 0 : insets.bottom;
  const margin = typing ? space[3] : space[5];
  const foot = footer && <View style={[s.footer, { paddingBottom: wide ? space[4] : bottom + space[4] }]}>{footer}</View>;
  const card = wide && [s.sheetCard, beside ? s.sheetBeside : s.sheetDialog];
  return (
    <Modal visible={visible} transparent animationType={wide ? "fade" : "slide"} onRequestClose={onClose} onDismiss={onDismiss} supportedOrientations={ORIENTATIONS}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.modalRoot}>
        <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={wide ? [s.cardArea, !beside && s.cardAreaDialog, { paddingTop: insets.top + margin, paddingBottom: bottom + margin }] : s.sheetArea} pointerEvents="box-none" onLayout={(e) => setArea(e.nativeEvent.layout.height)}>
          <View
            style={[s.sheet, card || { maxHeight }, { paddingBottom: footer ? 0 : wide ? space[4] : bottom + space[4] }]}
            onLayout={onClear && (!wide || beside) ? (e) => onClear(wide ? { left: e.nativeEvent.layout.x } : { top: e.nativeEvent.layout.y }) : undefined}
          >
            {!wide && <View style={s.grab} />}
            <View style={s.sheetHeader}>
              {header ?? <Text style={s.sheetTitle}>{title}</Text>}
              <Pressable onPress={onClose} style={s.close} accessibilityLabel="Close">
                <Icon name="close" size={14} color={colors.textMuted} />
              </Pressable>
            </View>
            <FormScroll contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: short && footer ? 0 : space[5] }}>
              {children}
              {short && foot ? <View style={{ marginTop: space[5], marginHorizontal: -space[5] }}>{foot}</View> : null}
            </FormScroll>
            {!short && foot}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * A small card that pops up over the control that opened it (Aditya, 2026-12-21: the sketch's
 * Draw and Objects pickers sit over the toolbar, not in a bottom sheet). `bottom` and `right` are
 * the card's distance from the screen's bottom and right edges; a tap outside closes it.
 */
export function Popover({
  visible,
  title,
  onClose,
  onDismiss,
  bottom,
  top,
  right,
  width,
  children,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** As on Sheet: after the pop-up has finished closing (iOS). */
  onDismiss?: () => void;
  /** Distance from the screen's bottom (a pop-up above a toolbar) or top (a menu under a button). */
  bottom?: number;
  top?: number;
  right: number;
  /** Fixed width for a grid of tiles; leave out to fit the content (a menu). */
  width?: number;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss} supportedOrientations={ORIENTATIONS}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.popover, { bottom, top, right, width, maxHeight: size["popover-max-h"] }]}>
        {title ? <Text style={s.popoverTitle}>{title}</Text> : null}
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: space[1] }} bounces={false}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export function SectionLabel({ children, count, action }: { children: ReactNode; count?: number; action?: ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionLabel}>{children}</Text>
      {count !== undefined && (
        <View style={s.count}>
          <Text style={s.countText}>{count}</Text>
        </View>
      )}
      <View style={{ flex: 1 }} />
      {action}
    </View>
  );
}

export function Eyebrow({ children, first }: { children: ReactNode; first?: boolean }) {
  return <Text style={[s.eyebrow, first && { marginTop: 0 }]}>{children}</Text>;
}

/** Tile used in the Add and Draw sheets. */
export function Tile({ icon, label, onPress, style }: { icon: IconName; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.tile, pressed && s.pressed, style]} accessibilityLabel={label}>
      <Icon name={icon} size={26} color={colors.text} strokeWidth={1.4} />
      <Text style={s.tileText}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: space[5], flex: 1 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.textFaint} {...props} style={[s.input, props.multiline && { minHeight: size["m-tile"], textAlignVertical: "top" }, props.style]} />;
}

/** A sheet with one choice to make: the options in a list, the current one ticked. */
export function OptionSheet<T extends string>({
  visible,
  title,
  value,
  options,
  onChange,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose} maxHeight="70%">
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={s.option} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }}>
          <Text style={{ flex: 1, fontFamily: sans, fontSize: type.callout, color: colors.text }}>{o.label}</Text>
          {o.value === value && <Icon name="check" size={18} color={colors.brand} />}
        </Pressable>
      ))}
    </Sheet>
  );
}

/** A select that opens a list in a sheet. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  placeholder = "Choose…",
  title,
}: {
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  placeholder?: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[s.input, s.selectRow]} accessibilityLabel={title}>
        <Text style={{ color: current ? colors.text : colors.textFaint, flex: 1 }} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <View style={{ transform: [{ rotate: "90deg" }] }}>
          <Icon name="chevron" size={14} color={colors.textMuted} />
        </View>
      </Pressable>
      <OptionSheet
        visible={open}
        title={title}
        value={value}
        options={options}
        onClose={() => setOpen(false)}
        onChange={(v) => {
          onChange(v);
          setOpen(false);
        }}
      />
    </>
  );
}

export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger" | "ghost";
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  // Disabled is plainly off (grey fill, faint label), not a washed-out version of the live colour.
  const bg = disabled && kind !== "ghost" ? colors.surfaceSubtle : { primary: colors.brand, secondary: colors.surfaceSubtle, danger: colors.danger, ghost: "transparent" }[kind];
  const fg = disabled ? colors.textFaint : kind === "primary" || kind === "danger" ? colors.onBrand : kind === "ghost" ? colors.brand : colors.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: !disabled && pressed ? 0.8 : 1 }, style]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon && <Icon name={icon} size={18} color={fg} />}
      <Text style={[s.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Mono measurement chip. `live` is the inverted style used while dragging. */
export function Chip({ text, live }: { text: string; live?: boolean }) {
  return (
    <View style={[s.chip, live && { backgroundColor: colors.dark }]}>
      <Text style={[s.chipText, live && { color: colors.onBrand }]}>{text}</Text>
    </View>
  );
}

/** Ask for one line of text. */
export function PromptSheet({
  visible,
  title,
  label,
  initial,
  placeholder,
  keyboardType,
  onSubmit,
  onChange,
  onClose,
  beside,
  onClear,
  extra,
  submitLabel = "Save",
}: {
  visible: boolean;
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  keyboardType?: TextInputProps["keyboardType"];
  onSubmit: (value: string) => void;
  /** Called as the main field is typed in, so other fields can follow it. */
  onChange?: (value: string) => void;
  onClose: () => void;
  /** On an iPad, a card at the right side rather than a dialog. */
  beside?: boolean;
  onClear?: (c: Clear) => void;
  /** More fields, shown under the main one. */
  extra?: ReactNode;
  submitLabel?: string;
}) {
  const [value, setValue] = useState(initial ?? "");
  // Reset to `initial` each time the sheet opens (adjusting state during render).
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setValue(initial ?? "");
  }
  const ok = value.trim().length > 0;
  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      beside={beside}
      onClear={onClear}
      footer={
        <>
          <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label={submitLabel} onPress={() => onSubmit(value)} style={{ flex: 1 }} disabled={!ok} />
        </>
      }
    >
      <Field label={label}>
        <Input
          value={value}
          onChangeText={(v) => (setValue(v), onChange?.(v))}
          placeholder={placeholder}
          autoFocus
          selectTextOnFocus
          clearButtonMode="while-editing"
          keyboardType={keyboardType}
          returnKeyType="done"
          onSubmitEditing={() => ok && onSubmit(value)}
        />
      </Field>
      {extra}
    </Sheet>
  );
}

export const s = themed(() => StyleSheet.create({
  circle: { width: size["control-xl"], height: size["control-xl"], borderRadius: radius.full, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow },
  pressed: { opacity: opacity.soft },
  pill: { flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: space[4], height: size["m-pill"], maxWidth: size["m-pill-max"], ...shadow },
  pillText: { fontFamily: sans, fontSize: type.footnote, color: colors.text, fontWeight: weight.medium },
  modalRoot: { flex: 1 },
  popover: { position: "absolute", backgroundColor: colors.surface, borderRadius: radius.xl, padding: space[4], ...shadow },
  popoverTitle: { fontFamily: sans, fontSize: type.label, fontWeight: weight.semibold, color: colors.text, marginBottom: space[1] },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  /** The whole window, the sheet at its bottom. */
  sheetArea: { flex: 1, justifyContent: "flex-end" },
  /** Wide windows: a card hugging its content, down the right side or in the middle. */
  cardArea: { flex: 1, paddingHorizontal: space[5] },
  cardAreaDialog: { justifyContent: "center" },
  sheetCard: { maxHeight: "100%", borderRadius: radius.xl },
  sheetBeside: { width: size["m-panel-w"], alignSelf: "flex-end" },
  sheetDialog: { width: "100%", maxWidth: size["form-w"], alignSelf: "center" },
  sheet: { backgroundColor: colors.sheet, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: "hidden" },
  grab: { alignSelf: "center", width: size["dock-btn"], height: space[2], borderRadius: radius.xs, backgroundColor: colors.grab, marginTop: space[3] },
  sheetHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[6], paddingTop: space[4], paddingBottom: space[3] },
  sheetTitle: { flex: 1, fontFamily: sans, fontSize: type.title3, fontWeight: weight.semibold, color: colors.text },
  close: { width: size["control-md"], height: size["control-md"], borderRadius: radius.full, backgroundColor: colors.surfaceSubtle, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", gap: space[3], paddingHorizontal: space[5], paddingTop: space[4], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.sheet },
  sectionRow: { flexDirection: "row", alignItems: "center", marginTop: space[5], marginBottom: space[3], gap: space[3] },
  sectionLabel: { fontFamily: sans, fontSize: type.subhead, fontWeight: weight.semibold, color: colors.text },
  count: { backgroundColor: colors.surfaceSubtle, borderRadius: radius.sm, paddingHorizontal: space[2] },
  countText: { fontSize: type.caption2, color: colors.textMuted, fontFamily: mono },
  eyebrow: { fontFamily: sans, fontSize: type.caption2, letterSpacing: tracking.wider, textTransform: "uppercase", color: colors.textMuted, marginTop: space[5], marginBottom: space[3], fontWeight: weight.medium },
  tile: { flex: 1, minHeight: size["m-tile"], backgroundColor: colors.surfaceSubtle, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", gap: space[3], paddingVertical: space[4] },
  tileText: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted },
  fieldLabel: { fontFamily: sans, fontSize: type.caption, color: colors.textMuted, marginBottom: space[3] },
  input: { backgroundColor: colors.surfaceSubtle, borderRadius: radius.md, paddingHorizontal: space[4], paddingVertical: space[4], fontFamily: sans, fontSize: type.subhead, color: colors.text, minHeight: size["control-xl"] },
  selectRow: { flexDirection: "row", alignItems: "center" },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: space[4], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  button: { height: size["m-button"], borderRadius: radius.lg, paddingHorizontal: space[5], flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[3] },
  buttonText: { fontFamily: sans, fontSize: type.subhead, fontWeight: weight.semibold },
  chip: { backgroundColor: colors.inkSoft, borderRadius: radius.sm, paddingHorizontal: space[2], paddingVertical: 1 },
  chipText: { fontFamily: mono, fontSize: type.caption2, color: colors.ink },
}));
