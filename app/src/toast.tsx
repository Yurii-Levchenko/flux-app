// Коротке повідомлення внизу екрана (напр. «Скоро буде»). Один хост у кореневому layout.
// На iOS модалки (сканер, пейвол) — окремі нативні шари над коренем, тож тост малюємо у FullWindowOverlay, інакше його не видно.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Text, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "./i18n";
import { colors, fonts, isDark } from "./ui";

type Listener = (text: string) => void;
let listener: Listener | null = null;

export function toast(text: string): void {
  listener?.(text);
}

/**
 * Показувати кнопки функцій, яких ще немає (алерти, біндери, sealed, bulk-скан…).
 * До захисту 07.12.2026 вимкнено: в основному сценарії (скан → ціна → «чи грейдити» → колекція) не видно заглушок.
 * Повернути — поставити true.
 */
export const SHOW_SOON = false;

/** Для функцій, яких ще немає: чесно кажемо, що вони в роботі. `what` — уже перекладена назва: comingSoon(t("Price alerts")). */
export function comingSoon(what: string): void {
  toast(t("{what} is coming soon — we're building it.", { what }));
}

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (t) => {
      setText(t);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setText(null));
      }, Math.max(2600, t.length * 55)); // довгий текст — довше на екрані
    };
    return () => {
      listener = null;
    };
  }, [opacity]);

  if (!text) return null;
  const toastView = (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 100, alignItems: "center", opacity }}
    >
      <View
        style={{
          backgroundColor: isDark ? "#26375A" : colors.navyDark,
          borderRadius: 16,
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          maxWidth: 480,
        }}
      >
        <Ionicons name="sparkles" size={16} color={colors.gold} />
        <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 14, flexShrink: 1 }}>{text}</Text>
      </View>
    </Animated.View>
  );
  return Platform.OS === "ios" ? <FullWindowOverlay>{toastView}</FullWindowOverlay> : toastView;
}
