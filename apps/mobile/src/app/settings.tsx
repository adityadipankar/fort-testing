import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { Button, Field, Input } from "../components/ui";
import { createApi } from "../lib/api";
import { useStore, useStoreApi } from "../lib/StoreContext";
import { colors } from "../theme";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const store = useStoreApi();
  const settings = useStore((s) => s.settings);
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [userName, setUserName] = useState(settings.userName);
  const [check, setCheck] = useState("");

  const save = async () => {
    await store.updateSettings({ apiUrl: apiUrl.trim(), userName: userName.trim() });
    void store.sync();
    router.back();
  };
  const test = async () => {
    setCheck("Checking…");
    try {
      await createApi(apiUrl.trim()).health();
      setCheck("Connected");
    } catch (e) {
      setCheck(`Can't reach the server: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 40 }}>
      <Pressable onPress={() => router.back()} style={st.back} accessibilityLabel="Back">
        <Icon name="back" size={18} color={colors.brand} />
        <Text style={{ color: colors.brand, fontSize: 16 }}>Projects</Text>
      </Pressable>
      <Text style={st.title}>Settings</Text>
      <Field label="Your name (shown as Surveyed by)">
        <Input value={userName} onChangeText={setUserName} placeholder="e.g. Stefan Brandt" autoCapitalize="words" />
      </Field>
      <Field label="Server address">
        <Input value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…" />
      </Field>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 }}>
        <Button label="Test connection" kind="secondary" onPress={test} />
        <Text style={{ color: colors.textMuted, flex: 1 }}>{check}</Text>
      </View>
      <Button label="Save" onPress={save} style={{ marginTop: 28 }} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 4, height: 44 },
  title: { fontSize: 30, fontWeight: "700", color: colors.text, marginBottom: 4 },
});
