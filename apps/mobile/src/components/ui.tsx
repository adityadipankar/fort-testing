import { createContext, useContext, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, mono, opacity, radius, sans, shadow, size, space, themed, tracking, type, weight } from "../theme";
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

/** Sheets open over the sketch canvas, which can be turned to landscape; elsewhere the app stays portrait. */
const LANDSCAPE_ONLY = ["landscape-left", "landscape-right"] as const;
const PORTRAIT_ONLY = ["portrait"] as const;

/**
 * True under the sketch canvas, the one screen locked to landscape. A sheet is its own window on
 * iOS, so it has to be told: there it stays landscape, elsewhere portrait like the screen under it.
 */
export const LandscapeAllowed = createContext(false);

/** Bottom sheet built on Modal, with a grab bar, title and close button. */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  header,
  maxHeight = "88%",
  onTop,
  onDismiss,
}: {
  visible: boolean;
  title?: string;
  header?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxHeight?: `${number}%` | number;
  /** Where the sheet's top edge sits on screen once laid out (again when the keyboard moves it), so a screen can keep its content clear of it. */
  onTop?: (y: number) => void;
  /** After the sheet has finished closing (iOS): the moment another screen, such as the photo picker, can be shown. */
  onDismiss?: () => void;
}) {
  const landscape = useContext(LandscapeAllowed);
  const insets = useSafeAreaInsets();
  return (
    // On the landscape sketch the sheet is a panel on the right half, full height, so the drawing
    // stays in view on the left (Aditya, 2026-12-21); elsewhere it rises from the bottom.
    <Modal visible={visible} transparent animationType={landscape ? "fade" : "slide"} onRequestClose={onClose} onDismiss={onDismiss} supportedOrientations={landscape ? LANDSCAPE_ONLY : PORTRAIT_ONLY}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[s.modalRoot, landscape && s.modalRootSide]}>
        <Pressable style={[s.scrim, landscape && s.scrimSide]} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={
            landscape
              ? [s.sheet, s.sheetSide, { paddingTop: insets.top, paddingBottom: footer ? 0 : insets.bottom + 12 }]
              : [s.sheet, { maxHeight, paddingBottom: footer ? 0 : insets.bottom + 12 }]
          }
          onLayout={!landscape && onTop ? (e) => onTop(e.nativeEvent.layout.y) : undefined}
        >
          {!landscape && <View style={s.grab} />}
          <View style={s.sheetHeader}>
            {header ?? <Text style={s.sheetTitle}>{title}</Text>}
            <Pressable onPress={onClose} style={s.close} accessibilityLabel="Close">
              <Icon name="close" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: space[5] }}>
            {children}
          </ScrollView>
          {footer && <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>{footer}</View>}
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
  bottom,
  top,
  right,
  width,
  children,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** Distance from the screen's bottom (a pop-up above a toolbar) or top (a menu under a button). */
  bottom?: number;
  top?: number;
  right: number;
  /** Fixed width for a grid of tiles; leave out to fit the content (a menu). */
  width?: number;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={PORTRAIT_ONLY}>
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
  onTop,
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
  onTop?: (y: number) => void;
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
      onTop={onTop}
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
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  popover: { position: "absolute", backgroundColor: colors.surface, borderRadius: radius.xl, padding: space[4], ...shadow },
  popoverTitle: { fontFamily: sans, fontSize: type.label, fontWeight: weight.semibold, color: colors.text, marginBottom: space[1] },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  /** Landscape: the panel sits on the right half; the drawing on the left stays clear (no dimming). */
  modalRootSide: { flexDirection: "row", justifyContent: "flex-end", alignItems: "stretch" },
  scrimSide: { backgroundColor: undefined },
  sheetSide: { width: "50%", borderTopRightRadius: radius.none, borderTopLeftRadius: radius.xl, borderBottomLeftRadius: radius.xl, ...shadow },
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
