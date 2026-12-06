// Спільне для фільтрів карток: кнопка «Фільтри» в полі пошуку, значки тегів на картках, вибір тегів у шторці.
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { t } from "./i18n";
import { TAGS } from "./marks";
import type { CardTag } from "./types";
import { CountBadge, colors, fonts } from "./ui";

type Tone = (typeof TAGS)[number]["tone"];

/** Кольори значка тегу: фон і колір іконки. */
export function tagColors(tone: Tone): { bg: string; fg: string } {
  switch (tone) {
    case "navy":
      return { bg: colors.hero, fg: "#FFFFFF" };
    case "up":
      return { bg: colors.up, fg: "#FFFFFF" };
    case "gold":
      return { bg: colors.gold, fg: "#122F5F" };
    case "down":
      return { bg: colors.down, fg: "#FFFFFF" };
    default:
      return { bg: "#5E6B80", fg: "#FFFFFF" };
  }
}

/** Значок фільтрів праворуч у полі пошуку; жовтий кружечок — скільки фільтрів увімкнено. */
export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={count ? t("Filters, {n} on", { n: count }) : t("Filters")}
      style={({ pressed }) => [{ width: 32, height: 32, alignItems: "center", justifyContent: "center", marginRight: -6 }, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name="options-outline" size={22} color={count ? colors.navy : colors.muted} />
      {count > 0 && (
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            backgroundColor: colors.gold,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 3,
          }}
        >
          <Text style={{ fontFamily: fonts.extrabold, color: "#122F5F", fontSize: 10 }}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Значки активних тегів картки (стовпчиком у правому верхньому куті плитки або рядком у списку). */
export function TagIcons({ tags, size = 20, row }: { tags: CardTag[]; size?: number; row?: boolean }) {
  const list = TAGS.filter((x) => tags.includes(x.value));
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: row ? "row" : "column", gap: 3 }}>
      {list.map((x) => {
        const c = tagColors(x.tone);
        return (
          <View
            key={x.value}
            accessibilityLabel={t(x.label)}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: c.bg,
              borderWidth: 1.5,
              borderColor: "rgba(255,255,255,0.9)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name={x.icon} size={Math.round(size * 0.55)} color={c.fg} />
          </View>
        );
      })}
    </View>
  );
}

/** Вибір тегів у шторці фільтрів (кілька одразу; картка підходить, якщо має хоч один). */
export function TagChips({ value, onToggle, counts }: { value: CardTag[]; onToggle: (tag: CardTag) => void; counts?: Map<CardTag, number> }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {TAGS.map((x) => {
        const on = value.includes(x.value);
        const c = tagColors(x.tone);
        const n = counts?.get(x.value) ?? 0;
        return (
          <Pressable
            key={x.value}
            onPress={() => onToggle(x.value)}
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: on ? c.bg : colors.border,
                backgroundColor: on ? c.bg : colors.surface,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name={x.icon} size={15} color={on ? c.fg : colors.muted} />
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: on ? c.fg : colors.text }}>{t(x.label)}</Text>
            {counts ? <CountBadge n={n} tint={on ? c.fg : undefined} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
