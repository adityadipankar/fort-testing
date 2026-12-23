import type { AreaKind, ShapeKind } from "@signal/core";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { AREA_NAME, isDefaultName } from "../lib/surveyOps";
import { colors, radius, sans, size, space, type } from "../theme";
import { Button, Eyebrow, Field, Input, Popover, Sheet, Tile, type Clear } from "./ui";

/** Where a toolbar pop-up sits: its distance from the screen's bottom and right edges. */
export type Anchor = { bottom: number; right: number };

export type Placing =
  | { kind: "object"; objectType: string; label: string }
  | { kind: "fixture"; fixture: "door" | "window"; label: string }
  | { kind: "annotation"; annotation: "text" | "info"; label: string };

/** The "Add" sheet from the mockups: technical objects, power outlets, architectural, annotations. */
export function AddSheet({ visible, onClose, onPick, anchor }: { visible: boolean; onClose: () => void; onPick: (p: Placing) => void; anchor: Anchor }) {
  return (
    <Popover visible={visible} onClose={onClose} width={size["popover-md"]} {...anchor}>
      <Eyebrow first>Technical object</Eyebrow>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Tile icon="wallObj" label="Wall" onPress={() => onPick({ kind: "object", objectType: "wall_object", label: "wall object" })} />
        <Tile icon="ceilingObj" label="Ceiling" onPress={() => onPick({ kind: "object", objectType: "ceiling_object", label: "ceiling object" })} />
        <Tile icon="floorObj" label="Floor" onPress={() => onPick({ kind: "object", objectType: "floor_object", label: "floor object" })} />
      </View>
      <Eyebrow>Power outlet</Eyebrow>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Tile icon="duplex" label="Duplex" onPress={() => onPick({ kind: "object", objectType: "power_duplex", label: "duplex outlet" })} />
        <Tile icon="quad" label="Quad" onPress={() => onPick({ kind: "object", objectType: "power_quad", label: "quad outlet" })} />
        <Tile icon="clock" label="Clock" onPress={() => onPick({ kind: "object", objectType: "power_clock", label: "clock outlet" })} />
      </View>
      <Eyebrow>Architectural</Eyebrow>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Tile icon="door" label="Door" onPress={() => onPick({ kind: "fixture", fixture: "door", label: "door" })} />
        <Tile icon="window" label="Window" onPress={() => onPick({ kind: "fixture", fixture: "window", label: "window" })} />
      </View>
      <Eyebrow>Annotation</Eyebrow>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Tile icon="text" label="Text" onPress={() => onPick({ kind: "annotation", annotation: "text", label: "text note" })} />
        <Tile icon="info" label="Info" onPress={() => onPick({ kind: "annotation", annotation: "info", label: "info marker" })} />
      </View>
    </Popover>
  );
}

export function DrawSheet({ visible, onClose, onDismiss, onPick, onScan, anchor }: { visible: boolean; onClose: () => void; onDismiss?: () => void; onPick: (k: ShapeKind) => void; onScan?: () => void; anchor: Anchor }) {
  return (
    <Popover visible={visible} onClose={onClose} onDismiss={onDismiss} width={size["popover-md"]} {...anchor}>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Tile icon="rect" label="Rectangle" onPress={() => onPick("rectangle")} />
        <Tile icon="polygon" label="Polygon" onPress={() => onPick("polygon")} />
      </View>
      <View style={{ flexDirection: "row", gap: space[3], marginTop: space[3] }}>
        <Tile icon="line" label="Line" onPress={() => onPick("line")} />
        <Tile icon="circle" label="Circle" onPress={() => onPick("circle")} />
      </View>
      {onScan && (
        // LiDAR iPhones and iPads only: RoomPlan draws the floor, ceiling, walls, doors and windows.
        <View style={{ flexDirection: "row", gap: space[3], marginTop: space[3] }}>
          <Tile icon="scan" label="Scan room" onPress={onScan} />
        </View>
      )}
    </Popover>
  );
}

const KINDS: AreaKind[] = ["wall", "floor", "ceiling", "table", "other"];
const KIND_LABEL: Record<AreaKind, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Other" };

/** Name a drawn shape as an area: what surface is it, and what is it called. */
export function AreaSheet({
  visible,
  initial,
  defaultName,
  onSave,
  onClose,
  onClear,
  title = "New area",
}: {
  visible: boolean;
  initial?: { kind: AreaKind; name: string; notes?: string };
  /** A free name for a new area of this kind, e.g. "Wall 2". */
  defaultName: (kind: AreaKind) => string;
  onSave: (v: { kind: AreaKind; name: string; notes: string }) => void;
  onClose: () => void;
  onClear?: (c: Clear) => void;
  title?: string;
}) {
  const [kind, setKind] = useState<AreaKind>(initial?.kind ?? "wall");
  const [name, setName] = useState(initial?.name ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  // Reset the form each time the sheet opens (adjusting state during render).
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      const k = initial?.kind ?? "wall";
      setKind(k);
      setName(initial?.name ?? defaultName(k));
      setNotes(initial?.notes ?? "");
    }
  }
  const pickKind = (k: AreaKind) => {
    // Follow the surface with the name until someone types their own.
    if (!name.trim() || isDefaultName(name, AREA_NAME[kind])) setName(defaultName(k));
    setKind(k);
  };
  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      beside
      onClear={onClear}
      footer={
        <>
          <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Save" onPress={() => onSave({ kind, name: name.trim() || defaultName(kind), notes })} style={{ flex: 1 }} />
        </>
      }
    >
      <Text style={{ color: colors.textMuted, marginTop: space[2] }}>Which surface does this outline?</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3], marginTop: space[3] }}>
        {KINDS.map((k) => (
          <Button key={k} label={KIND_LABEL[k]} kind={k === kind ? "primary" : "secondary"} onPress={() => pickKind(k)} style={{ height: size["m-send"] }} />
        ))}
      </View>
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder={defaultName(kind)} selectTextOnFocus clearButtonMode="while-editing" />
      </Field>
      <Field label="Notes">
        <Input value={notes} onChangeText={setNotes} multiline placeholder="Optional" />
      </Field>
    </Sheet>
  );
}

export function MenuSheet({
  visible,
  onClose,
  onDismiss,
  items,
  anchor,
}: {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  items: { label: string; icon: IconName; onPress: () => void }[];
  /** A pop-up under the ⋯ button, like the toolbar's Draw and Objects (Aditya, 2026-12-21). */
  anchor: { top: number; right: number };
}) {
  return (
    <Popover visible={visible} onClose={onClose} onDismiss={onDismiss} {...anchor}>
      {items.map((i) => (
        <Pressable
          key={i.label}
          onPress={i.onPress}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space[4], height: size["control-xl"], paddingLeft: space[3], paddingRight: space[6], borderRadius: radius.lg, backgroundColor: pressed ? colors.surfaceSubtle : undefined })}
        >
          <Icon name={i.icon} size={20} color={colors.text} />
          <Text style={{ fontFamily: sans, fontSize: type.subhead, color: colors.text }}>{i.label}</Text>
        </Pressable>
      ))}
    </Popover>
  );
}
