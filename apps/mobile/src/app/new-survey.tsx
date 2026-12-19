import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { Button, Field, Input } from "../components/ui";
import { newId, useStore, useStoreApi } from "../lib/StoreContext";
import { nextName } from "../lib/surveyOps";
import { useTheme } from "../lib/ThemeContext";
import { colors, radius, size, space, themed, type, weight } from "../theme";

/**
 * New survey in two steps: pick (or start) a project, name the room, and land
 * straight on its sketch. The room is made on the device, so this works offline;
 * only a new project needs the server.
 */
export default function NewSurveyScreen() {
  useTheme();
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const projects = useStore((s) => s.projects);
  const shared = useStore((s) => s.shared);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [newProject, setNewProject] = useState<string | null>(null); // the name being typed, or null
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const editable = [...projects, ...shared.filter((p) => p.access?.role !== "view")];

  const pick = (id: string) => {
    setProjectId(id);
    setName(nextName("Room", store.roomsOf(id).map((r) => r.name)));
  };

  const startProject = async () => {
    if (!newProject?.trim()) return;
    setBusy(true);
    setError("");
    try {
      pick(await store.createProject(newProject.trim()));
      setNewProject(null);
    } catch {
      setError("Starting a project needs a connection. Pick an existing project, or try again when you're online.");
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    if (!projectId || !name.trim()) return;
    const roomId = newId("rm");
    store.createRoom(projectId, roomId, name.trim(), code.trim());
    void store.sync();
    router.replace(`/room/${roomId}`);
  };

  return (
    <View style={[st.root, { paddingTop: space[5], paddingBottom: insets.bottom + space[5] }]}>
      <View style={st.head}>
        <Pressable onPress={() => (projectId ? setProjectId(null) : router.back())} style={st.headBtn} accessibilityRole="button">
          <Text style={st.headBtnText}>{projectId ? "Back" : "Cancel"}</Text>
        </Pressable>
        <Text style={st.headTitle}>New sketch</Text>
        <View style={st.headBtn} />
      </View>
      <Text style={st.step}>{projectId ? "Step 2 of 2 · Name the room" : "Step 1 of 2 · Pick a project"}</Text>

      {!projectId ? (
        <FlatList
          data={editable}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ paddingHorizontal: space[5] }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            newProject === null ? (
              <Pressable style={[st.row, st.newRow]} onPress={() => setNewProject("")} accessibilityRole="button">
                <Icon name="phPlus" size={size["icon-md"]} color={colors.brand} />
                <Text style={[st.rowTitle, { color: colors.brand }]}>New project</Text>
              </Pressable>
            ) : (
              <View style={st.card}>
                <Field label="Project name">
                  <Input value={newProject} onChangeText={setNewProject} placeholder="e.g. Frankfurt HQ Refit" autoFocus autoCapitalize="words" />
                </Field>
                {error ? <Text style={st.error}>{error}</Text> : null}
                <View style={{ flexDirection: "row", gap: space[3], marginTop: space[4] }}>
                  <Button label="Cancel" kind="secondary" onPress={() => (setNewProject(null), setError(""))} style={{ flex: 1 }} />
                  <Button label={busy ? "Creating…" : "Create"} disabled={busy || !newProject.trim()} onPress={() => void startProject()} style={{ flex: 1 }} />
                </View>
              </View>
            )
          }
          renderItem={({ item }) => (
            <Pressable style={st.row} onPress={() => pick(item.id)} accessibilityRole="button">
              <Icon name="folder" size={size["icon-md"]} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={st.rowTitle}>{item.name}</Text>
                <Text style={st.rowSub} numberOfLines={1}>
                  {[item.client, item.site].filter(Boolean).join(" · ") || `${store.roomsOf(item.id).length} rooms`}
                </Text>
              </View>
              <Icon name="chevron" size={size["icon-sm"]} color={colors.textFaint} />
            </Pressable>
          )}
        />
      ) : (
        <View style={{ paddingHorizontal: space[5] }}>
          <Text style={st.project}>{store.projectName(projectId)}</Text>
          <Field label="Room name">
            <Input value={name} onChangeText={setName} placeholder="e.g. Conference Room 4.02" autoFocus selectTextOnFocus />
          </Field>
          <Field label="Reference (optional)">
            <Input value={code} onChangeText={setCode} placeholder="e.g. CR-402" autoCapitalize="characters" />
          </Field>
          <Button label="Start sketch" icon="sketch" disabled={!name.trim()} onPress={start} style={{ marginTop: space[7] }} />
        </View>
      )}
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.sheet },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[4], height: size["control-xl"] },
  headBtn: { minWidth: size["control-xl"] * 2, height: size["control-xl"], justifyContent: "center" },
  headBtnText: { fontSize: type.callout, color: colors.brand },
  headTitle: { flex: 1, textAlign: "center", fontSize: type.headline, fontWeight: weight.semibold, color: colors.text },
  step: { fontSize: type.footnote, color: colors.textMuted, textAlign: "center", marginBottom: space[5] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[3] },
  newRow: { borderWidth: 1, borderColor: colors.border, borderStyle: "dashed" },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], marginBottom: space[3] },
  rowTitle: { fontSize: type.body, fontWeight: weight.semibold, color: colors.text },
  rowSub: { fontSize: type.footnote, color: colors.textMuted, marginTop: space[1] },
  project: { fontSize: type.title3, fontWeight: weight.semibold, color: colors.text, marginBottom: space[4] },
  error: { color: colors.danger, marginTop: space[3] },
}));
