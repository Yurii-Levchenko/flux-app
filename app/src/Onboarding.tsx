// Онбординг перед першим сканом (воронка — база знань, docs/03_product/mintbinder_funnel.md). Взірець — HoloDex:
// замість іконок — живі превʼю того, що людина побачить (ціна з джерелом, «грейдити чи ні»), вибір ігор і перехід
// одразу до першого скану. Без тарифу після онбордингу — 3 безкоштовні скани, далі пейвол (app/_layout.tsx).
// Між кроками — кнопки, свайп вліво / вправо або стрілки клавіатури у вебі. Превʼю на перших кроках по черзі показують
// п'ять карток Base Set. Ще раз — з Settings → How to use Mintbinder.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, ScrollView, Text, View, type PanResponderGestureState } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LogoBadge } from "./brand";
import { CATEGORIES, categoryLabel } from "./categories";
import { t, tk } from "./i18n";
import { PAINS, type Pain } from "./pains";
import { FREE_SCANS } from "./plans";
import { setPref, usePrefs } from "./prefs";
import type { Category } from "./types";
import { Button, Meta, Pill, colors, fonts, money, styles, type IconName, type Palette } from "./ui";

// Ціни прикладу — тим самим форматом, що й у застосунку (мова, символ валюти).
const usd = (n: number) => money(n, "USD");
const native = Platform.OS !== "web";

/** Картки для превʼю: справжні ціни з проду (GET /price) станом на 06–07.12.2026. Cardmarket — EUR × 1,16 (курс сервера, GET /fx).
 *  tint — колір ореолу під тип покемона, з палітри застосунку. */
type Featured = { name: string; number: string; image: string; raw: number; cardmarket: number; psa9: number; psa10: number; tint: keyof Palette };
const art = (n: number) => `https://assets.tcgdex.net/en/base/base1/${n}/high.webp`; // те саме джерело фото, що й у каталозі
const FEATURED: Featured[] = [
  { name: "Charizard", number: "#4/102", image: art(4), raw: 961.06, cardmarket: 320.48, psa9: 2715.02, psa10: 7273.13, tint: "down" },
  { name: "Blastoise", number: "#2/102", image: art(2), raw: 237.74, cardmarket: 130.5, psa9: 895, psa10: 7725, tint: "blue" },
  { name: "Venusaur", number: "#15/102", image: art(15), raw: 136.67, cardmarket: 136.16, psa9: 452.77, psa10: 3251, tint: "up" },
  { name: "Pikachu", number: "#58/102", image: art(58), raw: 7.87, cardmarket: 6.64, psa9: 84, psa10: 527, tint: "gold" },
  { name: "Mewtwo", number: "#10/102", image: art(10), raw: 80.96, cardmarket: 53.73, psa9: 378.5, psa10: 4200, tint: "steel" },
];
/** Очікуваний прибуток від грейдингу — та сама формула, що й у POST /grade-advice: шанси PSA 10 = 30 %, PSA 9 = 50 %,
 *  решта — як без грейду; мінус $25 за грейдинг і ціна, за яку картку можна продати зараз. Для всіх п'яти — «Варто грейдити». */
const profit = (f: Featured) => 0.3 * f.psa10 + 0.5 * f.psa9 + 0.2 * f.raw - 25 - f.raw;
const CYCLE_MS = 3200;

type Step = "price" | "pains" | "grade" | "binder" | "team" | "games" | "scan";
const STEPS: Step[] = ["price", "pains", "grade", "binder", "team", "games", "scan"];
const SHOWCASE: Step[] = ["price", "grade", "binder"]; // кроки з картками, що змінюються

const KICKER: Record<Step, string> = {
  price: tk("Welcome to Mintbinder"),
  pains: tk("Quick question"),
  grade: tk("Grade or not?"),
  binder: tk("Your binder"),
  team: tk("Who we are"),
  games: tk("Make it yours"),
  scan: tk("Your first scan"),
};
const TITLE: Record<Step, string> = {
  price: tk("Know what your card is worth in seconds"),
  pains: tk("What slows you down?"),
  grade: tk("See if grading pays off before you pay the fee"),
  binder: tk("Your whole collection, valued every day"),
  team: tk("Made by collectors, for collectors"),
  games: tk("What do you collect?"),
  scan: tk("Scan your first card"),
};
const TEXT: Record<Step, string> = {
  price: tk("Point the camera at a card. Mintbinder recognizes it and shows today's market price with the source: TCGplayer in the US, Cardmarket in Europe."),
  pains: tk("Pick all that apply. Your plan will show how Mintbinder handles each one."),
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

const horizontal = (g: PanResponderGestureState) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > 2.2 * Math.abs(g.dy);
const TRIGGER = 80; // скільки протягнути, щоб перейти на інший крок, px
const SLIDE = 70; // на скільки зсувається крок під час переходу, px

/** Увімкнено «Зменшити рух» у системі: тоді без автозміни карток і без анімації переходу між кроками. */
function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
    return () => sub.remove();
  }, []);
  return still;
}

/** Яка з п'яти карток зараз у превʼю. Сама змінюється кожні ~3 с, поки видно крок з карткою;
 *  з «Зменшити рух» — лише вручну (мініатюри під превʼю). Ручний вибір перезапускає таймер. */
function useFeatured(active: boolean, still: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    Image.prefetch(FEATURED.map((f) => f.image)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!active || still) return;
    const id = setTimeout(() => setI((x) => (x + 1) % FEATURED.length), CYCLE_MS);
    return () => clearTimeout(id);
  }, [active, still, i]);
  return [i, setI] as const;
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
  const still = useStill();
  const [featured, setFeatured] = useFeatured(SHOWCASE.includes(step), still);

  // Перехід між кроками: поточний крок відʼїжджає й гасне, новий заїжджає з протилежного боку.
  const shift = useRef(new Animated.Value(0)).current;
  const at = useRef(index);
  at.current = index;
  const busy = useRef(false);
  const go = (to: number) => {
    const from = at.current;
    if (busy.current || to < 0 || to >= STEPS.length || to === from) return;
    if (still) {
      shift.setValue(0);
      setIndex(to);
      return;
    }
    busy.current = true;
    const dir = to > from ? 1 : -1;
    Animated.timing(shift, { toValue: -dir * SLIDE, duration: 120, useNativeDriver: native }).start(() => {
      setIndex(to);
      shift.setValue(dir * SLIDE);
      Animated.timing(shift, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start(() => {
        busy.current = false;
      });
    });
  };
  const goRef = useRef(go);
  goRef.current = go;
  const next = () => (last ? onDone("scan") : go(index + 1));

  // Свайп: вліво — далі, вправо — назад. Ловимо у фазі capture, але лише явно горизонтальний рух,
  // тож вертикальна прокрутка й натискання на кнопки та варіанти працюють як раніше.
  const pan = useMemo(() => {
    let lastMove = 0;
    const back = () => Animated.spring(shift, { toValue: 0, useNativeDriver: native, bounciness: 6 }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => !busy.current && horizontal(g),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        lastMove = Date.now();
        const i = at.current;
        const edge = (g.dx > 0 && i === 0) || (g.dx < 0 && i === STEPS.length - 1);
        shift.setValue(g.dx * (edge ? 0.1 : 0.3)); // на першому й останньому кроці — лише легкий опір
      },
      onPanResponderRelease: (_, g) => {
        const flick = Date.now() - lastMove < 100 && Math.abs(g.vx) > 0.5 && Math.abs(g.dx) > 30;
        const i = at.current;
        const to = i + (g.dx < 0 ? 1 : -1);
        if ((Math.abs(g.dx) >= TRIGGER || flick) && to >= 0 && to < STEPS.length) goRef.current(to);
        else back();
      },
      onPanResponderTerminate: back,
    });
  }, [shift]);

  // У вебі — ще й стрілки клавіатури.
  useEffect(() => {
    if (native) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goRef.current(at.current + 1);
      if (e.key === "ArrowLeft") goRef.current(at.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]} {...pan.panHandlers}>
      {/* Шапка: стрілка назад зліва, крапки кроків по центру, «Пропустити» справа. Порожні краї тримають місце, щоб крапки не з'їжджали. */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, minHeight: 44 }}>
        <View style={{ width: 96, alignItems: "flex-start" }}>
          {index > 0 && (
            <Pressable onPress={() => go(index - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("Back")} style={{ padding: 8 }}>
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

      <Animated.View
        style={{
          flex: 1,
          opacity: shift.interpolate({ inputRange: [-SLIDE, 0, SLIDE], outputRange: [0, 1, 0], extrapolate: "clamp" }),
          transform: [{ translateX: shift }],
        }}
      >
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" }}>
          <Visual step={step} card={FEATURED[featured]} />
          {step === "price" && <CardPicker value={featured} onChange={setFeatured} />}
          <Text style={{ fontFamily: fonts.extrabold, color: colors.goldDark, fontSize: 13, letterSpacing: 1.2, textAlign: "center" }}>
            {t(KICKER[step]).toUpperCase()}
          </Text>
          <Text style={[styles.h1, { textAlign: "center", fontSize: 27 }]}>{t(TITLE[step])}</Text>
          {TEXT[step] ? <Text style={[styles.body, { textAlign: "center", color: colors.muted, lineHeight: 22 }]}>{t(TEXT[step])}</Text> : null}
          {step === "pains" && <PainPicker value={prefs.pains} onChange={(v) => setPref("pains", v)} />}
          {step === "games" && <GamePicker value={prefs.collects} onChange={(v) => setPref("collects", v)} />}
          {step === "scan" && <ScanTips free={prefs.plan === "free"} />}
        </ScrollView>
      </Animated.View>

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

/** Верх кроку: превʼю екрана застосунку там, де є що показати, інакше — велика іконка. На кроці з болями — нічого: там список. */
function Visual({ step, card }: { step: Step; card: Featured }) {
  if (step === "price") return <PricePreview f={card} />;
  if (step === "grade") return <GradePreview f={card} />;
  if (step === "binder") return <BinderPreview f={card} />;
  if (step === "pains") return null;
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

/** Нова картка в превʼю зʼявляється плавно: фото трохи повертається й збільшується, текст підіймається. */
function Swap({ k, card, children }: { k: string; card?: boolean; children: ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [k, v]);
  const transform = card
    ? [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["-8deg", "0deg"] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }]
    : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }];
  return <Animated.View style={{ opacity: v, transform }}>{children}</Animated.View>;
}

/** Фото картки з кольоровим ореолом під тип покемона. */
function CardArt({ f, width }: { f: Featured; width: number }) {
  const height = Math.round(width * 1.39);
  const halo = width + 26;
  return (
    <View style={{ width: width + 12, height: height + 8, alignItems: "center", justifyContent: "center" }}>
      <Swap k={f.name} card>
        <View style={{ position: "absolute", width: halo, height: halo, borderRadius: halo / 2, backgroundColor: colors[f.tint], opacity: 0.28, left: (width - halo) / 2, top: (height - halo) / 2 }} />
        <Image source={{ uri: f.image }} style={{ width, height, borderRadius: width / 12 }} contentFit="cover" accessibilityIgnoresInvertColors />
      </Swap>
    </View>
  );
}

function PricePreview({ f }: { f: Featured }) {
  return (
    <Frame>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <CardArt f={f} width={78} />
        <View style={{ flex: 1 }}>
          <Swap k={f.name}>
            <View style={{ gap: 2 }}>
              <Text style={styles.h3}>{f.name}</Text>
              <Meta text="Base Set" tag={f.number} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
                <Text style={[styles.muted, { fontSize: 12 }]}>{t("Market price")}</Text>
                <Pill label={t("Raw")} tone="muted" />
              </View>
              <Text style={{ fontFamily: fonts.black, fontSize: 28, color: colors.navy }}>{usd(f.raw)}</Text>
            </View>
          </Swap>
        </View>
      </View>
      <Swap k={f.name}>
        <View style={{ gap: 10 }}>
          <Row label="TCGplayer" value={usd(f.raw)} />
          <Row label="Cardmarket" value={`≈${usd(f.cardmarket)}`} />
        </View>
      </Swap>
      <Text style={[styles.muted, { fontSize: 12 }]}>{t("Different markets, different prices. We show both.")}</Text>
    </Frame>
  );
}

/** Мініатюри п'яти карток під превʼю ціни: видно, що їх кілька і яка зараз; натиснув — показує її. */
function CardPicker({ value, onChange }: { value: number; onChange: (i: number) => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: -4, marginBottom: 4 }}>
      {FEATURED.map((f, i) => {
        const on = i === value;
        return (
          <Pressable
            key={f.name}
            onPress={() => onChange(i)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={f.name}
            accessibilityState={{ selected: on }}
            style={{ borderRadius: 6, borderWidth: 2, borderColor: on ? colors.gold : "transparent", padding: 1, opacity: on ? 1 : 0.55, transform: [{ scale: on ? 1.08 : 1 }] }}
          >
            <Image source={{ uri: f.image }} style={{ width: 30, height: 42, borderRadius: 3 }} contentFit="cover" accessibilityIgnoresInvertColors />
          </Pressable>
        );
      })}
    </View>
  );
}

function GradePreview({ f }: { f: Featured }) {
  return (
    <Frame>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <CardArt f={f} width={40} />
        <Swap k={f.name}>
          <Text style={styles.h3}>{f.name}</Text>
          <Meta text="Base Set" tag={f.number} />
        </Swap>
      </View>
      <Swap k={f.name}>
        <View style={{ gap: 10 }}>
          <Row label={t("Raw")} value={usd(f.raw)} />
          <Row label="PSA 9" value={usd(f.psa9)} />
          <Row label="PSA 10" value={usd(f.psa10)} strong />
          <Row label={t("Grading fee")} value={usd(25)} muted />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.upSoft, borderRadius: 12, padding: 10 }}>
            <Ionicons name="checkmark-circle" size={22} color={colors.up} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.h3, { color: colors.up }]}>{t("Worth grading")}</Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.up }}>{t("Expected profit {profit}", { profit: usd(profit(f)) })}</Text>
            </View>
          </View>
        </View>
      </Swap>
    </Frame>
  );
}

/** Колекція: картка зі слабом і тегом, нижче — івент поруч. Без вигаданих сум: лише ціна PSA 9 з превʼю вище. */
function BinderPreview({ f }: { f: Featured }) {
  return (
    <Frame>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <CardArt f={f} width={46} />
        <View style={{ flex: 1 }}>
          <Swap k={f.name}>
            <View style={{ gap: 4 }}>
              <Text style={styles.h3}>{f.name}</Text>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Tag icon="ribbon" label="PSA 9" />
                <Tag icon="swap-horizontal" label={t("For trade")} />
              </View>
            </View>
          </Swap>
        </View>
        <Swap k={f.name}>
          <Text style={[styles.body, { fontFamily: fonts.black }]}>{usd(f.psa9)}</Text>
        </Swap>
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

/** Болі колекціонера: список, можна кілька. Відповіді бачить пейвол (src/pains.ts). */
function PainPicker({ value, onChange }: { value: Pain[]; onChange: (v: Pain[]) => void }) {
  const toggle = (p: Pain) => onChange(value.includes(p) ? value.filter((x) => x !== p) : PAINS.map((x) => x.id).filter((x) => x === p || value.includes(x)));
  return (
    <View style={{ gap: 10, marginTop: 4 }}>
      {PAINS.map(({ id, icon, label }) => {
        const on = value.includes(id);
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityLabel={t(label)}
            accessibilityState={{ checked: on }}
            onPress={() => toggle(id)}
            style={({ pressed }) => [
              styles.card,
              { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 2, borderColor: on ? colors.gold : colors.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: on ? colors.creamSoft : colors.blueSoft, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={icon} size={17} color={on ? colors.goldDark : colors.navy} />
            </View>
            <Text style={[styles.body, { fontFamily: fonts.extrabold, flex: 1 }]}>{t(label)}</Text>
            <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={22} color={on ? colors.goldDark : colors.faint} />
          </Pressable>
        );
      })}
    </View>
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
