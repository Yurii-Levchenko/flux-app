// Демо-пейвол: два тарифи (Basic — для колекціонерів, Trader — для тих, хто купує й продає) × рік / місяць.
// Оплата не підключена: кнопка вмикає демо-тариф на цьому пристрої (prefs.plan) і нічого не списує —
// так на захисті видно функції Trader (історія цін). Повторне натискання на активному тарифі вимикає демо.
// Відкривається з Home / Settings, а без тарифу — сам (жорсткий пейвол, див. app/_layout.tsx).
// Безкоштовного тарифу немає (рішення 06.12.2026): Basic або Trader (7-денний trial — на річній підписці),
// тож без тарифу пейвол не закривається — ні хрестика, ні «Not now». Виняток: прийшли із замка на картці —
// хрестик повертає до неї. Поки лишились безкоштовні скани (3 на пристрій), під кнопкою є посилання на сканер.
// ?tier=trader відкриває одразу Trader (напр. з дії, що потребує цього тарифу).
// Якщо в онбордингу людина обрала, що її гальмує (src/pains.ts), без тарифу замість загального списку функцій —
// її відповіді й те, як тариф кожну закриває; решта функцій — одним рядком.
// Ціни погоджені командою 04.12.2026: Basic $9,99/міс · $59,99/рік, Trader $19,99/міс · $119,99/рік; trial 7 днів лише на рік.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Logo } from "../src/brand";
import { reopenOnboarding } from "../src/Onboarding";
import { joinPhrases, locale, t, tk } from "../src/i18n";
import { PAINS, type Pain } from "../src/pains";
import { cancelPlace, freeScansLeft } from "../src/plans";
import { setPref, usePrefs } from "../src/prefs";
import { comingSoon, toast } from "../src/toast";
import { Button, colors, fonts, styles, type IconName } from "../src/ui";

type Tier = "pro" | "trader";
type Period = "year" | "month";

const NAVY = "#122F5F";
const PRICES: Record<Tier, Record<Period, number>> = {
  pro: { month: 9.99, year: 59.99 },
  trader: { month: 19.99, year: 119.99 },
};

/** pain — яку біль з онбордингу закриває функція: тоді в блоці «Під твої відповіді» її не дублюємо. */
type Perk = { icon: IconName; title: string; text: string; soon?: boolean; pain?: Pain };

// Pro — «знати, скільки коштує те, що маю». Trader — «заробляти й збирати спільноту».
const PERKS: Record<Tier, Perk[]> = {
  pro: [
    { icon: "scan", title: tk("Unlimited scans"), text: tk("No monthly limit"), pain: "value" },
    { icon: "ribbon", title: tk("PSA 9 & 10 prices"), text: tk("Know what a slab really sells for"), pain: "grade" },
    { icon: "medal", title: tk("Grade or not?"), text: tk("See if grading pays off before you submit"), pain: "grade" },
    { icon: "albums", title: tk("Your collection, valued daily"), text: tk("Add cards raw or graded and watch the total"), pain: "track" },
    { icon: "notifications", title: tk("Price alerts"), text: tk("We ping you on real moves, never fake timers"), soon: true },
    { icon: "book", title: tk("Unlimited binders"), text: tk("Organize cards the way you do at home"), soon: true },
    { icon: "download", title: tk("Export your collection"), text: tk("CSV or JSON, for insurance or resale"), pain: "track" },
  ],
  trader: [
    { icon: "diamond", title: tk("Everything in Basic"), text: tk("Unlimited scans, PSA prices, grading advice") },
    { icon: "trending-up", title: tk("Price history"), text: tk("Daily price chart and 30-day trend for every card"), pain: "flip" },
    { icon: "calendar", title: tk("Host events"), text: tk("Create trade nights, tournaments and card shows") },
    { icon: "analytics", title: tk("Price forecast"), text: tk("Where a card is heading in the next 30 days"), pain: "flip" },
    { icon: "megaphone", title: tk("Buy requests"), text: tk("Post the card you want, sellers come to you"), soon: true },
    { icon: "swap-horizontal", title: tk("Market spread"), text: tk("TCGplayer vs Cardmarket: buy low, sell high"), pain: "flip" },
    { icon: "chatbubbles", title: tk("Chat stickers"), text: tk("Trade talk with your crew"), soon: true },
    { icon: "checkmark-circle", title: tk("Verified trader badge"), text: tk("Buyers know you're legit"), soon: true },
  ],
};

const money = (n: number) => new Intl.NumberFormat(locale(), { style: "currency", currency: "USD" }).format(n);

// Пейвол на весь екран (fullScreenModal), тож відступ зверху — від safe area: інакше на iPhone логотип ховається під Dynamic Island.
export default function Pro() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ from?: string; tier?: string }>();
  const [tier, setTier] = useState<Tier>(params.tier === "trader" ? "trader" : "pro");
  const [period, setPeriod] = useState<Period>("year");
  const afterOnboarding = params.from === "onboarding";
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const p = PRICES[tier];
  const save = Math.round((1 - p.year / (p.month * 12)) * 100);
  const name = tier === "pro" ? "Basic" : "Trader";
  const prefs = usePrefs();
  const plan = prefs.plan;
  const active = plan === tier;
  const locked = plan === "free";
  const scansLeft = freeScansLeft(prefs);
  // Без тарифу хрестик лише тоді, коли пейвол відкрили із замка на картці (PSA, порада, графік): він повертає до неї.
  // Зі сканера й після онбордингу — без хрестика. close() без історії веде на «/», а звідти перевірка тарифу — далі.
  const closable = !locked || (!!params.from && params.from !== "onboarding" && params.from !== "scan");
  const backToOnboarding = locked && !closable;
  const head = headline(tier, params.from, locked && scansLeft <= 0);
  const perks = PERKS[tier].filter((perk) => !perk.soon);
  const soon = PERKS[tier].filter((perk) => perk.soon);
  const pains = locked ? PAINS.filter((pain) => prefs.pains.includes(pain.id)) : [];

  function subscribe() {
    if (active) {
      setPref("plan", "free");
      toast(t("Demo {name} turned off.", { name }));
      return;
    }
    setPref("plan", tier);
    toast(t("Demo: {name} is on. Payments aren't live yet, so nothing is charged.", { name }));
    // Прийшли з «Створити івент» і оформили Trader — одразу до форми івенту.
    if (params.from === "host" && tier === "trader") router.replace("/event/new");
    else close();
  }

  return (
    <View style={[styles.screen, { backgroundColor: NAVY }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, gap: 16 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {/* Без тарифу й без хрестика (після онбордингу чи зі сканера) — стрілка назад до останнього кроку онбордингу, щоб пейвол не був глухим. */}
          {backToOnboarding && (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Back")} onPress={reopenOnboarding} hitSlop={10} style={{ padding: 6, marginLeft: -6 }}>
              <Ionicons name="arrow-back" size={26} color={colors.cream} />
            </Pressable>
          )}
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, marginRight: "auto", marginLeft: backToOnboarding ? 8 : 0 }}>
            <Logo size={24} onLight />
          </View>
          {closable && (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Close")} onPress={close} hitSlop={10} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color={colors.cream} />
            </Pressable>
          )}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[styles.h1, { color: "#FFFFFF", fontSize: 30 }]}>{t(head.title)}</Text>
          <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 15 }}>
            {afterOnboarding && head.text === DEFAULT_TEXT.pro ? t("Get the most out of every card you scan.") : t(head.text)}
          </Text>
        </View>

        <TierSwitch tier={tier} onChange={setTier} />

        {pains.length > 0 ? (
          <PainFit pains={pains} tier={tier} onTrader={() => setTier("trader")} also={perks.filter((perk) => !perk.pain || !prefs.pains.includes(perk.pain)).map((perk) => t(perk.title))} />
        ) : (
          <View style={{ gap: 12 }}>
            {perks.map((perk) => (
              <View key={perk.title} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: "rgba(246,200,104,0.15)", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={perk.icon} size={19} color={colors.gold} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 15 }}>{t(perk.title)}</Text>
                  <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 13 }}>{t(perk.text)}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {soon.length > 0 && (
          // Чого ще немає — одним рядком: не відсуває кнопку тріалу за край екрана й не розмиває те, що вже працює.
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <SoonTag />
            <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 13, flexShrink: 1 }}>{joinPhrases(soon.map((perk) => t(perk.title)))}</Text>
          </View>
        )}

        <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
          <PlanCard
            active={period === "year"}
            onPress={() => setPeriod("year")}
            title={t("Yearly")}
            price={t("{price}/yr", { price: money(p.year) })}
            note={t("{price}/mo billed yearly", { price: money(p.year / 12) })}
            badge={t("Save {n}%", { n: save })}
          />
          <PlanCard
            active={period === "month"}
            onPress={() => setPeriod("month")}
            title={t("Monthly")}
            price={t("{price}/mo", { price: money(p.month) })}
            note={t("billed monthly")}
          />
        </View>

        <Button
          title={active ? t("Turn off demo {name}", { name }) : period === "year" ? t("Try {name} free for 7 days", { name }) : t("Join Mintbinder {name}", { name })}
          variant="gold"
          icon="diamond"
          onPress={subscribe}
        />
        <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 12, textAlign: "center" }}>
          {period === "year"
            ? t("Free for 7 days, then {price} per year. Renews automatically, cancel anytime in {place}.", { price: money(p.year), place: cancelPlace() })
            : t("{price} per month. Renews automatically, cancel anytime in {place}.", { price: money(p.month), place: cancelPlace() })}
        </Text>
        {locked && scansLeft > 0 && (
          <Text accessibilityRole="link" style={[link, { textAlign: "center", fontSize: 14 }]} onPress={() => router.replace("/scan")}>
            {t("Scan a card for free, {n} left", { n: scansLeft })}
          </Text>
        )}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 18 }}>
          <Text accessibilityRole="link" style={link} onPress={() => comingSoon(t("Purchases"))}>
            {t("Restore")}
          </Text>
          <Text accessibilityRole="link" style={link} onPress={() => router.push("/terms")}>
            {t("Terms")}
          </Text>
          <Text accessibilityRole="link" style={link} onPress={() => router.push("/privacy")}>
            {t("Privacy")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const link = { color: colors.cream, fontFamily: fonts.bold, fontSize: 13 };

const DEFAULT_TEXT = { pro: tk("For collectors who want real prices."), trader: tk("For dealers, flippers and event hosts.") };

/** Заголовок пейволу — під те, звідки людина прийшла: скінчились скани, замок PSA, порада, колекція. */
function headline(tier: Tier, from: string | undefined, outOfScans: boolean): { title: string; text: string } {
  if (tier === "trader") return { title: tk("Buy, sell and grow your trade"), text: DEFAULT_TEXT.trader };
  // Спершу — замок, з якого прийшли (людина хоче саме це), потім — скінчились скани.
  if (from === "graded-prices") return { title: tk("Unlock PSA 9 & 10 prices"), text: tk("See what a slab really sells for, from real eBay sales.") };
  if (from === "grade-advice") return { title: tk("Find out if grading pays off"), text: tk("PSA 9 and 10 prices, the grading fee and typical odds in one verdict.") };
  if (from === "collection") return { title: tk("Build your collection with Basic"), text: tk("Add cards raw or graded and watch the total value every day.") };
  if (outOfScans) {
    return { title: tk("Your free scans are used up"), text: tk("Keep scanning with Basic: unlimited scans, PSA prices and grading advice.") };
  }
  return { title: tk("Know the value of every card"), text: DEFAULT_TEXT.pro };
}

function TierSwitch({ tier, onChange }: { tier: Tier; onChange: (t: Tier) => void }) {
  const items: { value: Tier; label: string; sub: string }[] = [
    { value: "pro", label: "Basic", sub: t("Collector") },
    { value: "trader", label: "Trader", sub: t("Buy & sell") },
  ];
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 16, padding: 4 }}>
      {items.map((it) => {
        const active = it.value === tier;
        return (
          <Pressable
            key={it.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(it.value)}
            style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, backgroundColor: active ? colors.gold : "transparent" }}
          >
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: active ? NAVY : "#FFFFFF" }}>{it.label}</Text>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: active ? NAVY : colors.steel }}>{it.sub}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Відповіді з онбордингу («що тебе гальмує») і як тариф кожну закриває. Те, що є лише в Trader, на Basic позначене —
 *  натискання перемикає на Trader. Решта функцій тарифу — одним рядком нижче. */
function PainFit({ pains, tier, onTrader, also }: { pains: typeof PAINS; tier: Tier; onTrader: () => void; also: string[] }) {
  return (
    <View style={{ gap: 12, backgroundColor: "rgba(246,200,104,0.08)", borderRadius: 16, padding: 14 }}>
      <Text style={{ color: colors.gold, fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 1 }}>{t("Built around your answers").toUpperCase()}</Text>
      {pains.map((pain) => {
        const elsewhere = pain.trader && tier === "pro";
        return (
          <View key={pain.id} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Ionicons name={elsewhere ? "lock-closed" : "checkmark-circle"} size={20} color={elsewhere ? colors.steel : colors.gold} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 12 }}>{t(pain.label)}</Text>
              <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 15 }}>{t(pain.fix)}</Text>
            </View>
            {elsewhere && (
              <Pressable accessibilityRole="button" accessibilityLabel={t("Switch to {name}", { name: "Trader" })} onPress={onTrader} hitSlop={8} style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: colors.gold }}>
                <Text style={{ color: NAVY, fontFamily: fonts.extrabold, fontSize: 11 }}>Trader</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {also.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 13 }}>{t("Also included")}</Text>
          {also.map((title) => (
            <View key={title} style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: "rgba(255,255,255,0.08)" }}>
              <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 12 }}>{title}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function SoonTag() {
  return (
    <View style={{ borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: "rgba(135,174,194,0.5)" }}>
      <Text style={{ color: colors.steel, fontFamily: fonts.extrabold, fontSize: 10 }}>{t("SOON")}</Text>
    </View>
  );
}

function PlanCard({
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
        flex: 1,
        alignItems: "center",
        gap: 2,
        borderRadius: 16,
        paddingTop: 18,
        paddingBottom: 14,
        paddingHorizontal: 8,
        borderWidth: 2,
        borderColor: active ? colors.gold : "rgba(255,255,255,0.15)",
        backgroundColor: active ? "rgba(246,200,104,0.1)" : "rgba(255,255,255,0.04)",
      }}
    >
      {badge && (
        <View style={{ position: "absolute", top: -11, backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text style={{ color: NAVY, fontFamily: fonts.extrabold, fontSize: 11 }}>{badge}</Text>
        </View>
      )}
      {active && <Ionicons name="checkmark-circle" size={20} color={colors.gold} style={{ position: "absolute", top: 6, right: 6 }} />}
      <Text style={{ color: colors.steel, fontFamily: fonts.bold, fontSize: 13 }}>{title}</Text>
      <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 19 }}>{price}</Text>
      <Text style={{ color: colors.steel, fontFamily: fonts.semibold, fontSize: 11, textAlign: "center" }}>{note}</Text>
    </Pressable>
  );
}
