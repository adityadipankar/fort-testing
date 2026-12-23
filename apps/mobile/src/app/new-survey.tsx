import { DEFAULT_ROOM_TYPE, ROOM_TYPES, nextRoomCode, nextSketchName, type RoomType } from "@signal/core";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../components/Icon";
import { SyncBar } from "../components/SyncBadge";
import { Button, Field, Input, Select } from "../components/ui";
import { newId, useStore, useStoreApi } from "../lib/StoreContext";
import { nextName } from "../lib/surveyOps";
import { useTheme } from "../lib/ThemeContext";
import { useInsets } from "../lib/layout";
import { colors, column, radius, sans, size, space, themed, type, weight } from "../theme";

/**
 * New sketch on one screen: the project (the most recent one is already picked),
 * the room, and a line saying what will be made, as on the web: one sketch per
 * room, named from the project ("FHR Sketch 03"). The room is made on the device,
 * so this works offline; only a new project needs the server. A room name that
 * is already in the project opens that room's sketch instead of making another.
 */
export default function NewSurveyScreen() {
  useTheme();
  const insets = useInsets();
  const store = useStoreApi();
  const projects = useStore((s) => s.projects);
  const shared = useStore((s) => s.shared);
  const localRooms = useStore((s) => s.rooms);

  const editable = useMemo(() => [...projects, ...shared.filter((p) => p.access?.role !== "view")], [projects, shared]);
  // The most recent project: the latest edited on the server, or one a room was just made in on this phone.
  const recent = useMemo(() => {
    const at = new Map(editable.map((p) => [p.id, (p as { editedAt?: string }).editedAt ?? p.updatedAt ?? ""]));
    for (const r of Object.values(localRooms)) if (at.has(r.meta.projectId) && r.meta.updatedAt > at.get(r.meta.projectId)!) at.set(r.meta.projectId, r.meta.updatedAt);
    return [...at.entries()].sort((a, b) => b[1].localeCompare(a[1]))[0]?.[0] ?? null;
  }, [editable, localRooms]);

  const firstName = (id: string | null) => (id ? nextName("Room", store.roomsOf(id).map((r) => r.name)) : "");
  const [projectId, setProjectId] = useState<string | null>(recent);
  const [choosing, setChoosing] = useState(!recent);
  const [name, setName] = useState(() => firstName(recent));
  const [nameEdited, setNameEdited] = useState(false);
  const [code, setCode] = useState("");
  // The code follows the room name ("Boardroom" → "BO-01") until it is typed in.
  const [codeEdited, setCodeEdited] = useState(false);
  const [roomType, setRoomType] = useState<RoomType>(DEFAULT_ROOM_TYPE);
  const [newProject, setNewProject] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pick = (id: string) => {
    setProjectId(id);
    if (!nameEdited) setName(firstName(id));
    setChoosing(false);
  };

  const startProject = async () => {
    if (!newProject.trim()) return;
    setBusy(true);
    setError("");
    try {
      pick(await store.createProject(newProject.trim()));
      setNewProject("");
    } catch {
      setError("A new project needs a connection. Pick one of your projects, or try again when you're online.");
    } finally {
      setBusy(false);
    }
  };

  const rooms = projectId ? store.roomsOf(projectId) : [];
  const projectName = projectId ? store.projectName(projectId) : "";
  const trimmed = name.trim();
  const existing = rooms.find((r) => r.name.trim().toLowerCase() === trimmed.toLowerCase());
  const roomCode = codeEdited ? code : trimmed ? nextRoomCode(trimmed, rooms.map((r) => r.code)) : "";
  const sketchName = existing?.sketchName || nextSketchName(projectName, rooms.map((r) => r.sketchName));

  const create = () => {
    if (!projectId || !trimmed) return;
    if (existing) return router.replace(`/room/${existing.id}`);
    const roomId = newId("rm");
    store.createRoom(projectId, roomId, trimmed, roomCode.trim(), roomType);
    void store.sync();
    router.replace(`/room/${roomId}`);
  };

  return (
    // On iPhone this is a card below the status bar; on Android it fills the screen.
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === "android"} style={[st.root, { paddingTop: (Platform.OS === "android" ? insets.top : 0) + space[5], paddingBottom: insets.bottom + space[5] }]}>
      <View style={st.head}>
        <Pressable onPress={() => (choosing && projectId ? setChoosing(false) : router.back())} style={st.headBtn} accessibilityRole="button">
          <Text style={st.headBtnText}>{choosing && projectId ? "Back" : "Cancel"}</Text>
        </Pressable>
        <Text style={st.headTitle}>{choosing ? "Choose project" : "New sketch"}</Text>
        <View style={st.headBtn} />
      </View>
      <SyncBar />

      {choosing ? (
        <FlatList
          data={editable}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingTop: space[5] }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          ListHeaderComponent={
            <View style={st.card}>
              <Field label="New project">
                <Input value={newProject} onChangeText={setNewProject} placeholder="e.g. Frankfurt HQ Refit" autoCapitalize="words" returnKeyType="done" onSubmitEditing={() => void startProject()} />
              </Field>
              {error ? <Text style={st.error}>{error}</Text> : null}
              <Button label={busy ? "Creating…" : "Create project"} kind="secondary" disabled={busy || !newProject.trim()} onPress={() => void startProject()} style={{ marginTop: space[4] }} />
            </View>
          }
          ListEmptyComponent={<Text style={st.hint}>Your projects show here once you{"'"}re online.</Text>}
          renderItem={({ item }) => {
            const on = item.id === projectId;
            return (
              <Pressable style={[st.row, on && st.rowOn]} onPress={() => pick(item.id)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Icon name="folder" size={size["icon-md"]} color={on ? colors.brand : colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={st.rowTitle}>{item.name}</Text>
                  <Text style={st.rowSub} numberOfLines={1}>
                    {[item.client, item.site].filter(Boolean).join(" · ") || `${store.roomsOf(item.id).length} rooms`}
                  </Text>
                </View>
                {on && <Icon name="check" size={size["icon-md"]} color={colors.brand} />}
              </Pressable>
            );
          }}
        />
      ) : (
        <ScrollView contentContainerStyle={{ ...column, paddingHorizontal: space[5], paddingTop: space[5] }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <Field label="Project">
            <Pressable style={st.picker} onPress={() => setChoosing(true)} accessibilityRole="button" accessibilityLabel={`Project, ${projectName}. Change`}>
              <Icon name="folder" size={size["icon-md"]} color={colors.textMuted} />
              <Text style={st.pickerText} numberOfLines={1}>{projectName}</Text>
              <Text style={st.change}>Change</Text>
            </Pressable>
          </Field>
          <Field label="Room">
            <View style={st.picker}>
              <Icon name="room" size={size["icon-md"]} color={colors.textMuted} />
              <Input value={name} onChangeText={(v) => (setName(v), setNameEdited(true))} placeholder="e.g. Conference Room 4.02" selectTextOnFocus style={st.inlineInput} accessibilityLabel="Room" />
            </View>
          </Field>
          {!existing && (
            <Field label="Room code">
              <Input value={roomCode} onChangeText={(v) => (setCode(v), setCodeEdited(true))} placeholder="e.g. CR-402" autoCapitalize="characters" autoCorrect={false} />
            </Field>
          )}
          {!existing && (
            <Field label="Room type">
              <Select title="Room type" value={roomType} options={ROOM_TYPES.map((t) => ({ value: t.id, label: t.label }))} onChange={setRoomType} />
            </Field>
          )}
          {trimmed ? (
            <Text style={st.summary}>
              {existing ? (
                <>
                  <Text style={st.strong}>{trimmed}</Text> already has <Text style={st.strong}>{sketchName}</Text>. Open it to keep sketching.
                </>
              ) : (
                <>
                  Creates <Text style={st.strong}>{sketchName}</Text> for <Text style={st.strong}>{trimmed}</Text> in <Text style={st.strong}>{projectName}</Text>.
                </>
              )}
            </Text>
          ) : null}
          <Button label={existing ? "Open sketch" : "Create sketch"} icon="sketch" disabled={!trimmed} onPress={create} style={{ marginTop: space[6] }} />
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.sheet },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[4], height: size["control-xl"] },
  headBtn: { minWidth: size["control-xl"] * 2, height: size["control-xl"], justifyContent: "center" },
  headBtnText: { fontFamily: sans, fontSize: type.callout, color: colors.brand },
  headTitle: { flex: 1, textAlign: "center", fontFamily: sans, fontSize: type.headline, fontWeight: weight.semibold, color: colors.text },
  picker: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space[4], minHeight: size["control-xl"] },
  /** The Room name typed straight into a picker-style row, after the room icon. */
  inlineInput: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: space[0], fontWeight: weight.semibold, fontFamily: sans, fontSize: type.body },
  pickerText: { flex: 1, fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  change: { fontFamily: sans, fontSize: type.subhead, color: colors.brand },
  summary: { fontFamily: sans, fontSize: type.subhead, lineHeight: type.subhead * 1.4, color: colors.textMuted, marginTop: space[4] },
  strong: { fontWeight: weight.semibold, color: colors.text },
  hint: { fontFamily: sans, fontSize: type.subhead, color: colors.textMuted, textAlign: "center", marginTop: space[5] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[3], borderWidth: 1, borderColor: "transparent" },
  rowOn: { borderColor: colors.brand },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[5] },
  rowTitle: { fontFamily: sans, fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  rowSub: { fontFamily: sans, fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  error: { color: colors.danger, marginTop: space[3] },
}));
