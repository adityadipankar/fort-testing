import { useState, type ReactNode } from "react";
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
import { colors, mono, radius, shadow, themed } from "../theme";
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
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.modalRoot}>
        <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheet, { maxHeight, paddingBottom: footer ? 0 : insets.bottom + 12 }]} onLayout={onTop && ((e) => onTop(e.nativeEvent.layout.y))}>
          <View style={s.grab} />
          <View style={s.sheetHeader}>
            {header ?? <Text style={s.sheetTitle}>{title}</Text>}
            <Pressable onPress={onClose} style={s.close} accessibilityLabel="Close">
              <Icon name="close" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            {children}
          </ScrollView>
          {footer && <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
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

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={s.eyebrow}>{children}</Text>;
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
    <View style={{ marginTop: 14, flex: 1 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.textFaint} {...props} style={[s.input, props.multiline && { minHeight: 72, textAlignVertical: "top" }, props.style]} />;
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
      <Sheet visible={open} title={title} onClose={() => setOpen(false)} maxHeight="70%">
        {options.map((o) => (
          <Pressable
            key={o.value}
            onPress={() => {
              onChange(o.value);
              setOpen(false);
            }}
            style={s.option}
          >
            <Text style={{ flex: 1, fontSize: 16, color: colors.text }}>{o.label}</Text>
            {o.value === value && <Icon name="check" size={18} color={colors.brand} />}
          </Pressable>
        ))}
      </Sheet>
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
  const bg = { primary: colors.brand, secondary: colors.surfaceSubtle, danger: colors.danger, ghost: "transparent" }[kind];
  const fg = kind === "primary" || kind === "danger" ? colors.onBrand : kind === "ghost" ? colors.brand : colors.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }, style]}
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
          onChangeText={setValue}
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
  circle: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow },
  pressed: { opacity: 0.7 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 14, height: 34, maxWidth: 230, ...shadow },
  pillText: { fontSize: 13, color: colors.text, fontWeight: "500" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.sheet, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  grab: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.grab, marginTop: 8 },
  sheetHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  sheetTitle: { flex: 1, fontSize: 20, fontWeight: "600", color: colors.text },
  close: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceSubtle, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.sheet },
  sectionRow: { flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 8, gap: 6 },
  sectionLabel: { fontSize: 15, fontWeight: "600", color: colors.text },
  count: { backgroundColor: colors.surfaceSubtle, borderRadius: 4, paddingHorizontal: 5 },
  countText: { fontSize: 11, color: colors.textMuted, fontFamily: mono },
  eyebrow: { fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase", color: colors.textMuted, marginTop: 14, marginBottom: 8, fontWeight: "500" },
  tile: { flex: 1, minHeight: 72, backgroundColor: colors.surfaceSubtle, borderRadius: radius.m, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  tileText: { fontSize: 12, color: colors.textMuted },
  fieldLabel: { fontSize: 12, color: colors.textMuted, marginBottom: 6 },
  input: { backgroundColor: colors.surfaceSubtle, borderRadius: radius.s, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: colors.text, minHeight: 44 },
  selectRow: { flexDirection: "row", alignItems: "center" },
  option: { flexDirection: "row", alignItems: "center", paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  button: { height: 46, borderRadius: radius.m, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  buttonText: { fontSize: 15, fontWeight: "600" },
  chip: { backgroundColor: colors.inkSoft, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  chipText: { fontFamily: mono, fontSize: 11, color: colors.ink },
}));
