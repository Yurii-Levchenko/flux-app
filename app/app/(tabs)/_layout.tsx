// Нижня панель: Home · Collection · [Скан] · Sets · Events. Кнопка скану — золота, по центру.
// Search — теж вкладка (зберігає стан пошуку), але в панелі її немає: відкривається з шапок екранів.
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Tabs, router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t, tk } from "../../src/i18n";
import { colors, fonts, styles, type IconName } from "../../src/ui";

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: tk("Home"), icon: "home-outline", active: "home" },
  collection: { label: tk("Collection"), icon: "copy-outline", active: "copy" },
  sets: { label: tk("Sets"), icon: "layers-outline", active: "layers" },
  events: { label: tk("Events"), icon: "calendar-outline", active: "calendar" },
};

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const item = (name: string) => {
    const index = state.routes.findIndex((r) => r.name === name);
    const route = state.routes[index];
    const meta = TABS[name];
    const focused = state.index === index;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        onPress={() => {
          if (!focused) navigateToTab(route.key);
        }}
        style={{ flex: 1, alignItems: "center", gap: 2, paddingVertical: 6 }}
      >
        <View style={focused ? { backgroundColor: colors.blueSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 3 } : { paddingVertical: 3 }}>
          <Ionicons name={focused ? meta.active : meta.icon} size={21} color={focused ? colors.navy : colors.muted} />
        </View>
        <Text numberOfLines={1} style={{ fontSize: 11, fontFamily: focused ? fonts.extrabold : fonts.semibold, color: focused ? colors.navy : colors.muted }}>
          {t(meta.label)}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 12), alignItems: "center" }} pointerEvents="box-none">
      <View
        style={[
          styles.shadow,
          {
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: colors.surface,
            borderRadius: 28,
            marginHorizontal: 12,
            paddingHorizontal: 6,
            height: 64,
            width: "94%",
            maxWidth: 520,
            shadowOpacity: 0.12,
          },
        ]}
      >
        {item("index")}
        {item("collection")}
        <View style={{ width: 76 }} />
        {item("sets")}
        {item("events")}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Scan a card")}
        onPress={() => router.push("/scan")}
        style={({ pressed }) => [
          styles.shadow,
          {
            position: "absolute",
            bottom: Math.max(insets.bottom, 12) + 26,
            width: 66,
            height: 66,
            borderRadius: 33,
            backgroundColor: colors.gold,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 4,
            borderColor: colors.bg,
            shadowOpacity: 0.28,
          },
          pressed && { transform: [{ scale: 0.96 }] },
        ]}
      >
        <Ionicons name="scan" size={28} color="#122F5F" />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: t("Home") }} />
      <Tabs.Screen name="collection" options={{ title: t("Collection") }} />
      <Tabs.Screen name="sets" options={{ title: t("Sets") }} />
      <Tabs.Screen name="events" options={{ title: t("Events") }} />
      {/* Без `href: null`: у expo-router 58 він робить екран прихованим, і перехід на /search
          перекидає назад на головну. Панель кастомна й малює лише вкладки з TABS, тож Search там і так немає. */}
      <Tabs.Screen name="search" options={{ title: t("Search") }} />
    </Tabs>
  );
}
