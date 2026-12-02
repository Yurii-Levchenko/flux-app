// Короткий онбординг: що таке Mintbinder, хто ми, як користуватися. Показується при першому запуску
// і доступний з Settings → How to use Mintbinder.
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t, tk } from "./i18n";
import { Button, colors, fonts, styles, type IconName } from "./ui";

type Slide = { icon: IconName; kicker: string; title: string; text: string; points?: { icon: IconName; text: string }[] };

const SLIDES: Slide[] = [
  {
    icon: "sparkles",
    kicker: tk("Welcome to Mintbinder"),
    title: tk("Your Pokémon cards, priced and organized"),
    text: tk("Scan a card, see what it's worth today, and keep your whole collection in one binder that updates its value every day."),
  },
  {
    icon: "people",
    kicker: tk("Who we are"),
    title: tk("Made by collectors, for collectors"),
    text: tk("We're team Flux, a small group of card collectors and builders. We made Mintbinder because checking prices and deciding what to grade took us hours."),
  },
  {
    icon: "scan",
    kicker: tk("How to use it"),
    title: tk("Four things you'll do most"),
    text: "",
    points: [
      { icon: "scan", text: tk("Tap the gold button to scan a card. Mintbinder recognizes it and shows the price.") },
      { icon: "copy", text: tk("Add it to your Collection, raw or graded, and watch the total value.") },
      { icon: "pricetag", text: tk("Tag cards: looking for, for sale, for trade. Save the ones you want to your wishlist.") },
      { icon: "calendar", text: tk("Find trade nights and tournaments near you in Events, and go with friends.") },
    ],
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? colors.gold : colors.border }}
            />
          ))}
        </View>
        {!last && (
          <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button">
            <Text style={{ fontFamily: fonts.extrabold, color: colors.muted, fontSize: 15 }}>{t("Skip")}</Text>
          </Pressable>
        )}
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" }}>
        <View style={{ alignItems: "center", marginBottom: 10 }}>
          {index === 0 ? (
            // logo-icon.png — уже готова іконка із заокругленими кутами на білому тлі: показуємо її саму на весь розмір
            // і обрізаємо кути трохи ширшим радіусом, щоб біле тло в кутах не просвічувало.
            <View style={{ width: 120, height: 120, borderRadius: 30, overflow: "hidden", backgroundColor: colors.hero }}>
              <Image source={require("../assets/logo-icon.png")} style={{ width: 128, height: 128, margin: -4 }} resizeMode="cover" />
            </View>
          ) : (
            <View style={{ width: 120, height: 120, borderRadius: 36, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={slide.icon} size={54} color={colors.gold} />
            </View>
          )}
        </View>
        <Text style={{ fontFamily: fonts.extrabold, color: colors.goldDark, fontSize: 13, letterSpacing: 1.2, textAlign: "center" }}>
          {t(slide.kicker).toUpperCase()}
        </Text>
        <Text style={[styles.h1, { textAlign: "center", fontSize: 28 }]}>{t(slide.title)}</Text>
        {slide.text ? <Text style={[styles.body, { textAlign: "center", color: colors.muted, lineHeight: 22 }]}>{t(slide.text)}</Text> : null}
        {slide.points && (
          <View style={{ gap: 10, marginTop: 6 }}>
            {slide.points.map((p) => (
              <View key={p.text} style={[styles.card, { flexDirection: "row", gap: 12, alignItems: "center", padding: 14 }]}>
                <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.blueSoft, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={p.icon} size={18} color={colors.navy} />
                </View>
                <Text style={[styles.body, { flex: 1, lineHeight: 20 }]}>{t(p.text)}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" }}>
        <Button title={last ? t("Start collecting") : t("Next")} variant={last ? "gold" : "primary"} icon={last ? "arrow-forward" : undefined} onPress={() => (last ? onDone() : setIndex(index + 1))} />
        {index > 0 && <Button title={t("Back")} variant="ghost" onPress={() => setIndex(index - 1)} />}
      </View>
    </View>
  );
}
