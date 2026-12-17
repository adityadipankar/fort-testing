import type { AreaKind, ShapeKind } from "@signal/core";
import { useState } from "react";
import { Text, View } from "react-native";
import { colors } from "../theme";
import { Button, Eyebrow, Field, Input, Sheet, Tile } from "./ui";

export type Placing =
  | { kind: "object"; objectType: string; label: string }
  | { kind: "fixture"; fixture: "door" | "window"; label: string }
  | { kind: "annotation"; annotation: "text" | "info"; label: string };

/** The "Add" sheet from the mockups: technical objects, power outlets, architectural, annotations. */
export function AddSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (p: Placing) => void }) {
  return (
    <Sheet visible={visible} title="Add" onClose={onClose}>
      <Eyebrow>Technical object</Eyebrow>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tile icon="wallObj" label="Wall" onPress={() => onPick({ kind: "object", objectType: "wall_object", label: "wall object" })} />
        <Tile icon="ceilingObj" label="Ceiling" onPress={() => onPick({ kind: "object", objectType: "ceiling_object", label: "ceiling object" })} />
        <Tile icon="floorObj" label="Floor" onPress={() => onPick({ kind: "object", objectType: "floor_object", label: "floor object" })} />
      </View>
      <Eyebrow>Power outlet</Eyebrow>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tile icon="duplex" label="Duplex" onPress={() => onPick({ kind: "object", objectType: "power_duplex", label: "duplex outlet" })} />
        <Tile icon="quad" label="Quad" onPress={() => onPick({ kind: "object", objectType: "power_quad", label: "quad outlet" })} />
        <Tile icon="clock" label="Clock" onPress={() => onPick({ kind: "object", objectType: "power_clock", label: "clock outlet" })} />
      </View>
      <Eyebrow>Architectural</Eyebrow>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tile icon="door" label="Door" onPress={() => onPick({ kind: "fixture", fixture: "door", label: "door" })} />
        <Tile icon="window" label="Window" onPress={() => onPick({ kind: "fixture", fixture: "window", label: "window" })} />
      </View>
      <Eyebrow>Annotation</Eyebrow>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tile icon="text" label="Text" onPress={() => onPick({ kind: "annotation", annotation: "text", label: "text note" })} />
        <Tile icon="info" label="Info" onPress={() => onPick({ kind: "annotation", annotation: "info", label: "info marker" })} />
      </View>
    </Sheet>
  );
}

export function DrawSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (k: ShapeKind) => void }) {
  return (
    <Sheet visible={visible} title="Draw" onClose={onClose}>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <Tile icon="rect" label="Rectangle" onPress={() => onPick("rectangle")} />
        <Tile icon="polygon" label="Polygon" onPress={() => onPick("polygon")} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
        <Tile icon="line" label="Line" onPress={() => onPick("line")} />
        <Tile icon="circle" label="Circle" onPress={() => onPick("circle")} />
      </View>
    </Sheet>
  );
}

const KINDS: { kind: AreaKind; label: string }[] = [
  { kind: "wall", label: "Wall" },
  { kind: "floor", label: "Floor" },
  { kind: "ceiling", label: "Ceiling" },
  { kind: "table", label: "Table" },
  { kind: "other", label: "Other" },
];

/** Name a drawn shape as an area: what surface is it, and what is it called. */
export function AreaSheet({
  visible,
  initial,
  onSave,
  onClose,
  title = "New area",
}: {
  visible: boolean;
  initial?: { kind: AreaKind; name: string; notes?: string };
  onSave: (v: { kind: AreaKind; name: string; notes: string }) => void;
  onClose: () => void;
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
      setKind(initial?.kind ?? "wall");
      setName(initial?.name ?? "");
      setNotes(initial?.notes ?? "");
    }
  }
  const defaultName = KINDS.find((k) => k.kind === kind)!.label;
  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Save" onPress={() => onSave({ kind, name: name.trim() || defaultName, notes })} style={{ flex: 1 }} />
        </>
      }
    >
      <Text style={{ color: colors.textMuted, marginTop: 4 }}>Which surface does this outline?</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {KINDS.map((k) => (
          <Button key={k.kind} label={k.label} kind={k.kind === kind ? "primary" : "secondary"} onPress={() => setKind(k.kind)} style={{ height: 38 }} />
        ))}
      </View>
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder={kind === "wall" ? "e.g. North Wall" : defaultName} />
      </Field>
      <Field label="Notes">
        <Input value={notes} onChangeText={setNotes} multiline placeholder="Optional" />
      </Field>
    </Sheet>
  );
}

export function MenuSheet({ visible, onClose, items }: { visible: boolean; onClose: () => void; items: { label: string; icon: Parameters<typeof Button>[0]["icon"]; onPress: () => void; kind?: "primary" | "secondary" | "danger" }[] }) {
  return (
    <Sheet visible={visible} title="Survey" onClose={onClose} maxHeight="60%">
      <View style={{ gap: 8, marginTop: 4 }}>
        {items.map((i) => (
          <Button key={i.label} label={i.label} icon={i.icon} kind={i.kind ?? "secondary"} onPress={i.onPress} />
        ))}
      </View>
    </Sheet>
  );
}
