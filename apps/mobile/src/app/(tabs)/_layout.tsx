import { Tabs } from "expo-router";
import { Icon, type IconName } from "../../components/Icon";
import { useTheme } from "../../lib/ThemeContext";
import { colors, sans, size, type, weight } from "../../theme";

/** Survey first: Sketches (home), Projects, Account. Inside a project, room or flowmap the bar is hidden. */
const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Sketches", icon: "sketch" },
  { name: "projects", title: "Projects", icon: "folder" },
  { name: "account", title: "Account", icon: "account" },
];

export default function TabsLayout() {
  useTheme(); // the bar's colours follow the scheme
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontFamily: sans, fontSize: type.caption2, fontWeight: weight.medium },
        sceneStyle: { backgroundColor: colors.canvas },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{ title: t.title, tabBarIcon: ({ color }) => <Icon name={t.icon} size={size["icon-lg"]} color={String(color)} /> }}
        />
      ))}
    </Tabs>
  );
}
