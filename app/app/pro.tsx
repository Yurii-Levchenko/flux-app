// Демо-пейвол Mintbinder Pro. Оплата не підключена: кнопка лише показує, що платежі ще не працюють.
// Відкривається з Home / Settings і один раз після онбордингу (?from=onboarding): тоді є ще «Continue with Free».
// Ціни — гіпотеза з KB (docs/02_collectibles/COLLECTIBLES_ANALYSIS.md): $7,99/міс або $59,99/рік, trial 7 днів лише на рік.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Logo, SLOGAN } from "../src/brand";
import { t, tk } from "../src/i18n";
import { comingSoon, toast } from "../src/toast";
import { Button, Pill, colors, fonts, styles, type IconName } from "../src/ui";

type Plan = "year" | "month";

const PERKS: { icon: IconName; title: string; text: string }[] = [
  { icon: "scan", title: tk("Unlimited scans"), text: tk("Scan your whole binder, no daily cap") },
  { icon: "ribbon", title: tk("PSA 9 & 10 prices"), text: tk("Know what a slab really sells for") },
  { icon: "trending-up", title: tk("Price history & alerts"), text: tk("We ping you on real moves, never fake timers") },
  { icon: "book", title: tk("Unlimited binders"), text: tk("Organize cards the way you do at home") },
];

export default function Pro() {
  const insets = useSafeAreaInsets();
  const [plan, setPlan] = useState<Plan>("year");
  const { from } = useLocalSearchParams<{ from?: string }>();
  const afterOnboarding = from === "onboarding";
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={[styles.screen, { backgroundColor: "#122F5F" }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable accessibilityLabel={t("Close")} onPress={close} hitSlop={10} style={{ alignSelf: "flex-end", padding: 6 }}>
          <Ionicons name="close" size={26} color={colors.cream} />
        </Pressable>

        <View style={{ alignItems: "center", gap: 10 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 }}>
            <Logo size={30} />
          </View>
          <Pill label="PRO" tone="gold" />
          <Text style={[styles.h1, { color: "#FFFFFF", textAlign: "center", fontSize: 32 }]}>{t(SLOGAN)}</Text>
          {afterOnboarding && (
            <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 15, textAlign: "center" }}>
              {t("Get the most out of every card you scan.")}
            </Text>
          )}
        </View>

        <View style={{ gap: 14, marginVertical: 10 }}>
          {PERKS.map((p) => (
            <View key={p.title} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: "rgba(246,200,104,0.15)", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={p.icon} size={20} color={colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 16 }}>{t(p.title)}</Text>
                <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 13 }}>{t(p.text)}</Text>
              </View>
            </View>
          ))}
        </View>

        <PlanOption
          active={plan === "year"}
          onPress={() => setPlan("year")}
          title={t("Yearly")}
          price={t("$59.99 / year")}
          note={t("Just $5.00 / month · 7 days free")}
          badge={t("SAVE 37%")}
        />
        <PlanOption active={plan === "month"} onPress={() => setPlan("month")} title={t("Monthly")} price={t("$7.99 / month")} note={t("Cancel anytime")} />

        <Button
          title={plan === "year" ? t("Start 7-day free trial") : t("Subscribe")}
          variant="gold"
          icon="diamond"
          onPress={() => toast(t("Demo: payments aren't live yet, so nothing is charged."))}
          style={{ marginTop: 6 }}
        />
        <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 12, textAlign: "center" }}>
          {plan === "year"
            ? t("Free for 7 days, then $59.99 per year. Cancel anytime in your App Store settings.")
            : t("Cancel anytime in your App Store settings.")}
        </Text>
        {afterOnboarding && (
          <Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={{ alignSelf: "center", paddingVertical: 6 }}>
            <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 15 }}>{t("Continue with Free")}</Text>
          </Pressable>
        )}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 18 }}>
          <Text style={link} onPress={() => comingSoon(t("Purchases"))}>
            {t("Restore")}
          </Text>
          <Text style={link} onPress={() => router.push("/terms")}>
            {t("Terms")}
          </Text>
          <Text style={link} onPress={() => router.push("/privacy")}>
            {t("Privacy")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const link = { color: colors.cream, fontFamily: fonts.bold, fontSize: 13 };

function PlanOption({
  active,
  onPress,
  title,
  price,
  note,
  badge,
}: {
  active: boolean;
  onPress: () => void;
  title: string;
  price: string;
  note: string;
  badge?: string;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 18,
        padding: 16,
        borderWidth: 2,
        borderColor: active ? colors.gold : "rgba(255,255,255,0.15)",
        backgroundColor: active ? "rgba(246,200,104,0.1)" : "rgba(255,255,255,0.04)",
      }}
    >
      <Ionicons name={active ? "radio-button-on" : "radio-button-off"} size={22} color={active ? colors.gold : colors.steel} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 16 }}>{title}</Text>
        <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 13 }}>{note}</Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4 }}>
        {badge && <Pill label={badge} tone="gold" />}
        <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold }}>{price}</Text>
      </View>
    </Pressable>
  );
}
