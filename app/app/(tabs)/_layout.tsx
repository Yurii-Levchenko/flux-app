// Вкладки Home · Collection · Sets · Events; сама нижня панель — src/BottomNav.tsx (вона ж і на екранах сету й картки).
// Search — теж вкладка (зберігає стан пошуку), але в панелі її немає: відкривається з шапок екранів.
import type { BottomTabBarProps } from "expo-router/tabs";
import { Tabs } from "expo-router";

import { BottomNav, isTabName } from "../../src/BottomNav";
import { t } from "../../src/i18n";
import { colors } from "../../src/ui";

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const current = state.routes[state.index]?.name ?? "";
  return (
    <BottomNav
      active={isTabName(current) ? current : null}
      onTab={(name) => {
        const route = state.routes.find((r) => r.name === name);
        if (route && current !== name) navigateToTab(route.key);
      }}
    />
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
