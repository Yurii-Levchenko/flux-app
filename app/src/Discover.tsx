// Блоки екрана Events у стилі Luma Discover: категорії з кольоровими значками, картки міст.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

import { CATEGORIES, cityName, cityTint } from "./events";
import { t, tn } from "./i18n";
import type { CityCount, EventCategory } from "./types";
import { colors, fonts, styles } from "./ui";

export { SectionHeader } from "./ui";

/** «Browse by Category»: два рядки «таблеток» з кольоровими значками, гортаються вбік. */
export function CategoryChips({ active, onToggle }: { active: EventCategory[]; onToggle: (c: EventCategory) => void }) {
  const rows = [CATEGORIES.slice(0, Math.ceil(CATEGORIES.length / 2)), CATEGORIES.slice(Math.ceil(CATEGORIES.length / 2))];
  return (
    // flexGrow: 0 — інакше в режимі карти горизонтальний ScrollView розтягується на всю висоту й зсуває карту вниз.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, flexDirection: "column" }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((c) => {
            const on = active.includes(c.value);
            return (
              <Pressable
                key={c.value}
                onPress={() => onToggle(c.value)}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: on ? c.color : colors.border,
                    backgroundColor: on ? c.color : colors.surface,
                  },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons name={c.icon} size={18} color={on ? "#FFFFFF" : c.color} />
                <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: on ? "#FFFFFF" : colors.text }}>{t(c.label)}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

/** Кольорова «листівка» міста зі значком і назвою (у Luma тут фото міста). */
export function CityCard({ city, width = 160 }: { city: CityCount; width?: number }) {
  const tint = cityTint(city.city);
  return (
    <Pressable
      onPress={() => router.push(`/city/${encodeURIComponent(city.city)}`)}
      style={({ pressed }) => [{ width, height: 120, borderRadius: 18, backgroundColor: tint, overflow: "hidden", padding: 12, justifyContent: "space-between" }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ position: "absolute", width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(255,255,255,0.12)", right: -40, top: -50 }} />
      <View style={{ position: "absolute", width: 90, height: 90, borderRadius: 45, backgroundColor: "rgba(0,0,0,0.10)", right: 10, bottom: -40 }} />
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.22)", borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="business" size={16} color="#FFFFFF" />
      </View>
      <View>
        <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 20 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {cityName(city.city)}
        </Text>
        <Text style={{ color: "#FFFFFF", fontFamily: fonts.semibold, fontSize: 12 }}>
          {tn(city.count, "{n} event", "{n} events")}
        </Text>
      </View>
    </Pressable>
  );
}

export function CityCards({ cities }: { cities: CityCount[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {cities.map((c) => (
        <CityCard key={c.city} city={c} />
      ))}
    </ScrollView>
  );
}
