// Нижня панель: Home · Collection · [Скан] · Sets · Search. Кнопка скану — золота, по центру.
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Tabs, router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, styles, type IconName } from "../../src/ui";

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: "Home", icon: "home-outline", active: "home" },
  collection: { label: "Collection", icon: "copy-outline", active: "copy" },
  sets: { label: "Sets", icon: "layers-outline", active: "layers" },
  search: { label: "Search", icon: "search-outline", active: "search" },
};

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const item = (index: number) => {
    const route = state.routes[index];
    const meta = TABS[route.name];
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
        <Text style={{ fontSize: 11, fontFamily: focused ? fonts.extrabold : fonts.semibold, color: focused ? colors.navy : colors.muted }}>
          {meta.label}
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
        {item(0)}
        {item(1)}
        <View style={{ width: 76 }} />
        {item(2)}
        {item(3)}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan a card"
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
        <Ionicons name="scan" size={28} color={colors.navyDark} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="collection" options={{ title: "Collection" }} />
      <Tabs.Screen name="sets" options={{ title: "Sets" }} />
      <Tabs.Screen name="search" options={{ title: "Search" }} />
    </Tabs>
  );
}
