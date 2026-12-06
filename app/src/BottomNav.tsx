// Нижня панель: Home · Collection · [Скан] · Sets · Events. Кнопка скану — золота, по центру.
// Та сама панель на вкладках і поверх екранів сету й картки (там вона повертає на потрібну вкладку).
import { Ionicons } from "@expo/vector-icons";
import { router, useRootNavigationState, useSegments } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t, tk } from "./i18n";
import { colors, fonts, styles, type IconName } from "./ui";

export type TabName = "index" | "collection" | "sets" | "events";

export const TABS: Record<TabName, { label: string; icon: IconName; active: IconName; href: string }> = {
  index: { label: tk("Home"), icon: "home-outline", active: "home", href: "/" },
  collection: { label: tk("Collection"), icon: "copy-outline", active: "copy", href: "/collection" },
  sets: { label: tk("Sets"), icon: "layers-outline", active: "layers", href: "/sets" },
  events: { label: tk("Events"), icon: "calendar-outline", active: "calendar", href: "/events" },
};

export const isTabName = (name: string): name is TabName => name in TABS;

export function BottomNav({ active, onTab }: { active: TabName | null; onTab: (name: TabName) => void }) {
  const insets = useSafeAreaInsets();
  const item = (name: TabName) => {
    const meta = TABS[name];
    const focused = active === name;
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        onPress={() => onTab(name)}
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
            // Рамка — щоб у темній темі панель не зливалася з картками під нею (графік виглядав «поверх» панелі).
            borderWidth: 1,
            borderColor: colors.border,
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

/** Вкладка, з якої відкрили поточний екран (лежить під ним у стеку). */
function useTabBelow(): TabName | null {
  const root = useRootNavigationState();
  const tabs = root?.routes?.find((r) => r.name === "(tabs)");
  const st = tabs?.state;
  const name = st && typeof st.index === "number" ? st.routes[st.index]?.name : undefined;
  return name && isTabName(name) ? name : name === undefined && tabs ? "index" : null;
}

/** Панель поверх екранів сету й картки: тап по вкладці закриває ці екрани й відкриває вкладку. */
export function StackBottomNav() {
  const below = useTabBelow();
  return (
    <BottomNav
      active={below}
      onTab={(name) => {
        if (router.canDismiss()) router.dismissAll();
        router.navigate(TABS[name].href as never);
      }}
    />
  );
}

/** Екрани поверх вкладок, на яких нижня панель лишається. */
const WITH_NAV = new Set(["set", "card"]);

/** Для кореневого layout: показує панель, коли відкрито сет або картку. */
export function StackBottomNavGate() {
  const segments = useSegments() as string[];
  return WITH_NAV.has(segments[0] ?? "") ? <StackBottomNav /> : null;
}
