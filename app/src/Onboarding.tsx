// Онбординг перед першим сканом (воронка — база знань, docs/03_product/mintbinder_funnel.md). Взірець — HoloDex:
// замість іконок — живі превʼю того, що людина побачить (ціна з джерелом, «грейдити чи ні»), вибір ігор і перехід
// одразу до першого скану. Без тарифу після онбордингу — 3 безкоштовні скани, далі пейвол (app/_layout.tsx).
// Цифри в превʼю — справжні ціни Blastoise (Base Set) з проду 06.12.2026. Ще раз — з Settings → How to use Mintbinder.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LogoBadge } from "./brand";
import { CATEGORIES, categoryLabel } from "./categories";
import { t, tk } from "./i18n";
import { FREE_SCANS } from "./plans";
import { setPref, usePrefs } from "./prefs";
import type { Category } from "./types";
import { Button, Meta, Pill, colors, fonts, money, styles, type IconName } from "./ui";

const BLASTOISE = "https://assets.tcgdex.net/en/base/base1/2/high.webp"; // те саме джерело фото, що й у каталозі
// Ціни прикладу — тим самим форматом, що й у застосунку (мова, символ валюти).
const usd = (n: number) => money(n, "USD");

type Step = "price" | "grade" | "binder" | "team" | "games" | "scan";
const STEPS: Step[] = ["price", "grade", "binder", "team", "games", "scan"];

const KICKER: Record<Step, string> = {
  price: tk("Welcome to Mintbinder"),
  grade: tk("Grade or not?"),
  binder: tk("Your binder"),
  team: tk("Who we are"),
  games: tk("Make it yours"),
  scan: tk("Your first scan"),
};
const TITLE: Record<Step, string> = {
  price: tk("Know what your card is worth in seconds"),
  grade: tk("See if grading pays off before you pay the fee"),
  binder: tk("Your whole collection, valued every day"),
  team: tk("Made by collectors, for collectors"),
  games: tk("What do you collect?"),
  scan: tk("Scan your first card"),
};
const TEXT: Record<Step, string> = {
  price: tk("Point the camera at a card. Mintbinder recognizes it and shows today's market price with the source: TCGplayer in the US, Cardmarket in Europe."),
  grade: tk("Real PSA 9 and PSA 10 sales next to the raw price, the grading fee and typical odds — then a clear verdict."),
  binder: tk("Add cards raw or graded, tag what you want to sell or trade, and find trade nights near you."),
  team: tk("We're team Flux, a small group of card collectors and builders. We made Mintbinder because checking prices and deciding what to grade took us hours. And since the hobby is better together, Events helps you find trade nights, tournaments and card shows near you."),
  games: tk("Pick one or more. Sets will open on your first pick."),
  scan: "",
};

/** Куди далі: «scan» — «Start scanning», «plans» — одразу до тарифів (без 3 безкоштовних сканів), без аргументу — Skip. */
export type OnboardingExit = "scan" | "plans";

// Повернення з пейволу стрілкою «назад»: онбординг відкривається знову, одразу на останньому кроці.
let resumeAtEnd = false;
export function reopenOnboarding() {
  resumeAtEnd = true;
  setPref("onboarded", false);
}

export function Onboarding({ onDone }: { onDone: (next?: OnboardingExit) => void }) {
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const [index, setIndex] = useState(() => {
    if (!resumeAtEnd) return 0;
    resumeAtEnd = false;
    return STEPS.length - 1;
  });
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const free = prefs.plan === "free";
  const next = () => (last ? onDone("scan") : setIndex(index + 1));

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      {/* Шапка: стрілка назад зліва, крапки кроків по центру, «Пропустити» справа. Порожні краї тримають місце, щоб крапки не з'їжджали. */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, minHeight: 44 }}>
        <View style={{ width: 96, alignItems: "flex-start" }}>
          {index > 0 && (
            <Pressable onPress={() => setIndex(index - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("Back")} style={{ padding: 8 }}>
              <Ionicons name="arrow-back" size={24} color={colors.navy} />
            </Pressable>
          )}
        </View>
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 6 }} accessibilityLabel={t("Step {n} of {total}", { n: index + 1, total: STEPS.length })}>
          {STEPS.map((s, i) => (
            <View key={s} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? colors.gold : colors.border }} />
          ))}
        </View>
        <View style={{ width: 96, alignItems: "flex-end" }}>
          {/* На останньому кроці без тарифу «Пропустити» веде до тарифів, а не в сканер. */}
          {(!last || free) && (
            <Pressable onPress={() => onDone(last ? "plans" : undefined)} hitSlop={10} accessibilityRole="button" style={{ padding: 8 }}>
              <Text style={{ fontFamily: fonts.extrabold, color: colors.muted, fontSize: 15 }}>{t("Skip")}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" }}>
        <Visual step={step} />
        <Text style={{ fontFamily: fonts.extrabold, color: colors.goldDark, fontSize: 13, letterSpacing: 1.2, textAlign: "center" }}>
          {t(KICKER[step]).toUpperCase()}
        </Text>
        <Text style={[styles.h1, { textAlign: "center", fontSize: 27 }]}>{t(TITLE[step])}</Text>
        {TEXT[step] ? <Text style={[styles.body, { textAlign: "center", color: colors.muted, lineHeight: 22 }]}>{t(TEXT[step])}</Text> : null}
        {step === "games" && <GamePicker value={prefs.collects} onChange={(v) => setPref("collects", v)} />}
        {step === "scan" && <ScanTips free={prefs.plan === "free"} />}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" }}>
        <Button
          title={last ? t("Start scanning") : t("Next")}
          variant={last ? "gold" : "primary"}
          icon={last ? "scan" : undefined}
          onPress={next}
        />
        {/* Другий рядок завжди займає місце: інакше на останньому кроці основна кнопка підстрибує. */}
        <View style={{ opacity: last && free ? 1 : 0 }} pointerEvents={last && free ? "auto" : "none"} accessibilityElementsHidden={!(last && free)} importantForAccessibility={last && free ? "auto" : "no-hide-descendants"}>
          <Button title={t("See plans first")} variant="ghost" onPress={() => onDone("plans")} />
        </View>
      </View>
    </View>
  );
}

/** Верх кроку: превʼю екрана застосунку там, де є що показати, інакше — велика іконка. */
function Visual({ step }: { step: Step }) {
  if (step === "price") return <PricePreview />;
  if (step === "grade") return <GradePreview />;
  if (step === "binder") return <BinderPreview />;
  if (step === "team") return <View style={{ alignItems: "center", marginBottom: 6 }}><LogoBadge size={110} /></View>;
  const icon: IconName = step === "games" ? "layers" : "scan";
  return (
    <View style={{ alignItems: "center", marginBottom: 6 }}>
      <View style={{ width: 110, height: 110, borderRadius: 34, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={50} color={colors.gold} />
      </View>
    </View>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return <View style={[styles.card, styles.shadow, { padding: 14, gap: 10, marginBottom: 6 }]}>{children}</View>;
}

function PricePreview() {
  return (
    <Frame>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <Image source={{ uri: BLASTOISE }} style={{ width: 74, height: 103, borderRadius: 6 }} contentFit="cover" accessibilityIgnoresInvertColors />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.h3}>Blastoise</Text>
          <Meta text="Base Set" tag="#2/102" />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
            <Text style={[styles.muted, { fontSize: 12 }]}>{t("Market price")}</Text>
            <Pill label={t("Raw")} tone="muted" />
          </View>
          <Text style={{ fontFamily: fonts.black, fontSize: 28, color: colors.navy }}>{usd(237.74)}</Text>
        </View>
      </View>
      <Row label="TCGplayer" value={usd(237.74)} />
      <Row label="Cardmarket" value={`≈${usd(130.5)}`} />
      <Text style={[styles.muted, { fontSize: 12 }]}>{t("Different markets, different prices. We show both.")}</Text>
    </Frame>
  );
}

function GradePreview() {
  return (
    <Frame>
      <Row label={t("Raw")} value={usd(237.74)} />
      <Row label="PSA 9" value={usd(895)} />
      <Row label="PSA 10" value={usd(7725)} strong />
      <Row label={t("Grading fee")} value={usd(25)} muted />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 10 }}>
        <Ionicons name="checkmark-circle" size={22} color={colors.up} />
        <Text style={[styles.h3, { color: colors.up }]}>{t("Worth grading")}</Text>
      </View>
    </Frame>
  );
}

/** Колекція: картка зі слабом і тегом, нижче — івент поруч. Без вигаданих сум: лише ціна PSA 9 з превʼю вище. */
function BinderPreview() {
  return (
    <Frame>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Image source={{ uri: BLASTOISE }} style={{ width: 46, height: 64, borderRadius: 4 }} contentFit="cover" accessibilityIgnoresInvertColors />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.h3}>Blastoise</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Tag icon="ribbon" label="PSA 9" />
            <Tag icon="swap-horizontal" label={t("For trade")} />
          </View>
        </View>
        <Text style={[styles.body, { fontFamily: fonts.black }]}>{usd(895)}</Text>
      </View>
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.blueSoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="calendar" size={17} color={colors.navy} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontFamily: fonts.extrabold }]}>{t("Trade night")}</Text>
          <Text style={styles.muted}>{t("Events near you")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.faint} />
      </View>
    </Frame>
  );
}

function Tag({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.surfaceAlt, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Ionicons name={icon} size={11} color={colors.muted} />
      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.muted }}>{label}</Text>
    </View>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={[styles.body, muted && { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.body, { fontFamily: strong ? fonts.black : fonts.extrabold }, muted && { color: colors.muted }]}>{value}</Text>
    </View>
  );
}

/** Вибір ігор, як у HoloDex: сітка 2 × 3, можна кілька. Перша обрана відкривається на «Сетах». */
function GamePicker({ value, onChange }: { value: Category[]; onChange: (v: Category[]) => void }) {
  const toggle = (c: Category) => onChange(value.includes(c) ? value.filter((x) => x !== c) : CATEGORIES.map((x) => x.value).filter((x) => x === c || value.includes(x)));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
      {CATEGORIES.map(({ value: c }) => {
        const on = value.includes(c);
        return (
          <Pressable
            key={c}
            accessibilityRole="checkbox"
            accessibilityLabel={categoryLabel(c)}
            accessibilityState={{ checked: on }}
            onPress={() => toggle(c)}
            style={({ pressed }) => [
              styles.card,
              { flexBasis: "47%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderWidth: 2, borderColor: on ? colors.gold : colors.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={20} color={on ? colors.goldDark : colors.faint} />
            <Text style={[styles.body, { fontFamily: fonts.extrabold, flexShrink: 1 }]}>{categoryLabel(c)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ScanTips({ free }: { free: boolean }) {
  const tips: { icon: IconName; text: string }[] = [
    { icon: "square", text: t("Lay the card on a plain dark surface.") },
    { icon: "text", text: t("Keep the name and number in focus.") },
    { icon: "sunny", text: t("Tilt holo cards to avoid glare.") },
  ];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ alignSelf: "center", backgroundColor: colors.creamSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
        <Text style={{ fontFamily: fonts.extrabold, color: colors.goldDark, fontSize: 14 }}>
          {free ? t("{n} free scans, no payment needed", { n: FREE_SCANS }) : t("Unlimited scans on your plan")}
        </Text>
      </View>
      {tips.map((tip) => (
        <View key={tip.text} style={[styles.card, { flexDirection: "row", gap: 12, alignItems: "center", padding: 14 }]}>
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.blueSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={tip.icon} size={17} color={colors.navy} />
          </View>
          <Text style={[styles.body, { flex: 1 }]}>{tip.text}</Text>
        </View>
      ))}
    </View>
  );
}
