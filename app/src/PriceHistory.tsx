// Історія цін на сторінці картки (тариф Trader).
// 1) Тренд за 30 днів — середні ціни Cardmarket за 30 / 7 / 1 день і тренд (є одразу, з TCGdex).
// 2) Графік за рік: останні 30 днів — крива з середніх Cardmarket (avg30 → avg7 → avg1 → trend) і наші щоденні знімки
//    (GET /price-history, з 05.12.2026) поверх неї; від року до 30 днів тому — ДЕМО-дані пунктиром з підписом,
//    поки справжньої історії немає. Без тренду Cardmarket — лише наші знімки.
// Графіки — лінійні (react-native-svg), у кольорах бренду. Без Trader видно лише сіру лінію без цифр і кнопку «Unlock»: дані справжні, але не прочитати.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useId, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";

import { getPriceHistory } from "./api";
import { convert, useMoney } from "./currency";
import { t, tk } from "./i18n";
import { usePrefs } from "./prefs";
import type { CardmarketTrend, PriceHistory as History, PriceSeries } from "./types";
import { Card, Chip, Pill, colors, fonts, money, shortDate, styles } from "./ui";

const PERIODS = [
  { label: tk("1W"), days: 7 },
  { label: tk("1M"), days: 30 },
  { label: tk("3M"), days: 90 },
  { label: tk("1Y"), days: 365 },
  { label: tk("All"), days: 0 },
] as const;
const CHART_HEIGHT = 110;
const MASK = "•••";
const AXIS_WIDTH = 44; // місце зліва під ціни ліній сітки

/** Коротка ціна для осі: від 100 — без копійок. */
function axisMoney(v: number, currency?: string): string {
  const text = money(v >= 100 ? Math.round(v) : v, currency);
  return v >= 100 ? text.replace(/[.,]00(?=\D*$)/, "") : text; // money завжди дає копійки: «€361.00» → «€361»
}
const YEAR = 365;
const DAY_MS = 86_400_000;

type TimelinePoint = { day: string; value: number; demo: boolean };

export function PriceHistory({ cardId, trend }: { cardId: string; trend: CardmarketTrend | null | undefined }) {
  const prefs = usePrefs();
  const locked = prefs.plan !== "trader";
  const [history, setHistory] = useState<History | null>(null);
  const [days, setDays] = useState<number>(30);

  useEffect(() => {
    let live = true;
    setHistory(null);
    getPriceHistory(cardId).then(
      (h) => live && setHistory(h),
      () => live && setHistory({ card_id: cardId, since: null, series: [] }),
    );
    return () => {
      live = false;
    };
  }, [cardId]);

  // Один ряд: у валюті з налаштувань (USD — TCGplayer, EUR — Cardmarket), з них — найдовший.
  useMoney(); // курс EUR→USD прийшов — перемальовуємо
  const series = useMemo(() => pickSeries(history?.series ?? [], prefs.currency), [history, prefs.currency]);
  // Усе — у валюті з налаштувань: ряд у валюті джерела множимо на курс; курсу немає — лишаємо валюту джерела.
  const inPref = (from: string | undefined) => {
    const k = from ? convert(1, from, prefs.currency) : null;
    return k === null ? { k: 1, currency: from, converted: false } : { k, currency: prefs.currency, converted: k !== 1 };
  };
  const tv = inPref(trend?.currency);
  const sv = inPref(series?.currency);
  const points = useMemo(() => {
    if (!series) return [];
    if (!days) return series.points;
    const from = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    return series.points.filter((p) => p.day >= from);
  }, [series, days]);

  // Рік: демо (пунктир) + 30 днів Cardmarket зі знімками. null — тренду немає, показуємо лише знімки.
  const timeline = useMemo(() => (trend ? buildTimeline(cardId, trend, history?.series ?? []) : null), [cardId, trend, history]);
  const shown = useMemo(() => {
    if (!timeline) return null;
    const from = isoDay(Date.now() - (days || YEAR) * DAY_MS);
    return timeline.filter((p) => p.day >= from);
  }, [timeline, days]);
  const demoCount = shown?.filter((p) => p.demo).length ?? 0;

  const trendLine = trend ? trendPoints(trend) : [];
  const change = trend?.trend && trend.avg30 ? (trend.trend - trend.avg30) / trend.avg30 : null;

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={styles.h3}>{t("Price history")}</Text>
        <TraderGate locked={locked} from="price-history" />
      </View>

      {trendLine.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={styles.muted}>{t("Cardmarket averages, last 30 days")}</Text>
            {change !== null && <ChangeBadge change={change} locked={locked} />}
          </View>
          <LineChart values={trendLine.map((b) => b.value * tv.k)} labels={trendLine.map((b) => t(b.label))} currency={tv.currency} locked={locked} />
        </View>
      )}

      <View style={{ gap: 8 }}>
        {/* Періоди — лише коли є з чого обирати: поки знімків менше двох, перемикачі нічого б не змінювали. */}
        {(timeline || (series?.points.length ?? 0) >= 2) && (
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {PERIODS.map((p) => (
              <Chip key={p.label} label={t(p.label)} active={days === p.days} onPress={() => setDays(p.days)} />
            ))}
          </View>
        )}
        {shown && shown.length >= 2 ? (
          <>
            <LineChart
              values={shown.map((p) => p.value * tv.k)}
              days={shown.map((p) => p.day)}
              positions={positionsOf(shown)}
              dashedUntil={demoCount}
              currency={tv.currency}
              locked={locked}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: AXIS_WIDTH }}>
              <Text style={[styles.muted, { fontSize: 11 }]}>{shortDate(shown[0].day)}</Text>
              <Text style={[styles.muted, { fontSize: 11 }]}>{shortDate(shown[shown.length - 1].day)}</Text>
            </View>
            <Legend demo={demoCount > 0} />
            {tv.converted && trend && (
              <Text style={[styles.muted, { fontSize: 11 }]}>{t("≈ Converted from {from} at the app's exchange rate.", { from: trend.currency })}</Text>
            )}
          </>
        ) : !history ? (
          <Text style={styles.muted}>{t("Loading…")}</Text>
        ) : points.length >= 2 ? (
          <>
            <LineChart values={points.map((p) => p.market * sv.k)} days={points.map((p) => p.day)} currency={sv.currency} locked={locked} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: AXIS_WIDTH }}>
              <Text style={[styles.muted, { fontSize: 11 }]}>{shortDate(points[0].day)}</Text>
              <Text style={[styles.muted, { fontSize: 11 }]}>{shortDate(points[points.length - 1].day)}</Text>
            </View>
          </>
        ) : (
          <Text style={styles.muted}>
            {history.since
              ? t("We started tracking this card on {date}. The chart fills in day by day.", { date: shortDate(history.since) })
              : t("We record this card's price daily from now on. Check back in a few days.")}
          </Text>
        )}
        {!shown && series && <Text style={[styles.muted, { fontSize: 11 }]}>{t("Daily market price, {source}", { source: series.source.replace(" (via TCGdex)", "") })}</Text>}
      </View>
      {timeline && trend && <Forecast past={timeline.slice(-31)} trend={trend} k={tv.k} currency={tv.currency} locked={locked} />}
    </Card>
  );
}

const FORECAST_DAYS = 30;
const DAMPING = 0.5; // ринок карток часто повертається до середнього — нахил тренду беремо наполовину

type Forecast = { center: number[]; low: number[]; high: number[] };

/** Прогноз на 30 днів — проста статистична модель на реальних середніх Cardmarket, без LLM і навчання:
 *  1) пряма (найменші квадрати) через avg30 (−30 дн.), avg7 (−7), avg1 (−1) і trend (сьогодні);
 *  2) від сьогоднішньої ціни йдемо з половиною цього нахилу;
 *  3) коридор: розкид чотирьох середніх відносно їх середнього (5–40%), що розширюється як √(днів/30). */
export function forecastFrom(tr: CardmarketTrend): Forecast | null {
  const raw: [number, number | null][] = [[-30, tr.avg30], [-7, tr.avg7], [-1, tr.avg1], [0, tr.trend]];
  const pts = raw.filter((p): p is [number, number] => p[1] !== null && p[1] > 0);
  if (pts.length < 2) return null;
  const n = pts.length;
  const mx = pts.reduce((s, [x]) => s + x, 0) / n;
  const my = pts.reduce((s, [, y]) => s + y, 0) / n;
  const sxx = pts.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const slope = sxx ? pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / sxx : 0;
  const ys = pts.map(([, y]) => y);
  const vol = Math.min(0.4, Math.max(0.05, (Math.max(...ys) - Math.min(...ys)) / my));
  const start = pts[n - 1][1];
  const center: number[] = [];
  const low: number[] = [];
  const high: number[] = [];
  for (let d = 0; d <= FORECAST_DAYS; d++) {
    const c = Math.max(0.01, start + slope * DAMPING * d);
    const half = c * vol * Math.sqrt(d / FORECAST_DAYS);
    center.push(c);
    low.push(Math.max(0.01, c - half));
    high.push(c + half);
  }
  return { center, low, high };
}

/** Прогноз ціни (Trader): останні 30 днів суцільною лінією, далі — пунктир прогнозу й коридор «від — до». */
function Forecast({ past, trend, k, currency, locked }: { past: TimelinePoint[]; trend: CardmarketTrend; k: number; currency?: string; locked: boolean }) {
  const [width, setWidth] = useState(0);
  const f = useMemo(() => forecastFrom(trend), [trend]);
  if (!f || past.length < 2) return null;
  const pastV = past.map((p) => p.value * k);
  const center = f.center.map((v) => v * k);
  const low = f.low.map((v) => v * k);
  const high = f.high.map((v) => v * k);
  const now = center[0];
  const end = center[FORECAST_DAYS];
  const change = (end - now) / now;
  const min = Math.min(...pastV, ...low);
  const max = Math.max(...pastV, ...high);
  const pad = 8;
  const total = past.length - 1 + FORECAST_DAYS;
  const x = (i: number) => pad + ((width - 2 * pad) * i) / total;
  const y = (v: number) => (max === min ? CHART_HEIGHT / 2 : pad + (CHART_HEIGHT - 2 * pad) * (1 - (v - min) / (max - min)));
  const today = past.length - 1;
  const line = (vals: number[], from: number) => vals.map((v, i) => `${i ? "L" : "M"}${x(from + i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const band = `${line(high, today)} ${[...low]
    .reverse()
    .map((v, i) => `L${x(today + FORECAST_DAYS - i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(" ")} Z`;
  const accent = locked ? colors.faint : colors.gold;
  const endDay = isoDay(Date.now() + FORECAST_DAYS * DAY_MS);

  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={[styles.body, { fontFamily: fonts.extrabold }]}>{t("Price forecast for the next 30 days")}</Text>
        <ChangeBadge change={change} locked={locked} />
      </View>
      <View style={{ height: CHART_HEIGHT }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={CHART_HEIGHT}>
            <Path d={band} fill={locked ? colors.faint : colors.blue} fillOpacity={0.22} />
            <Line x1={x(today)} x2={x(today)} y1={0} y2={CHART_HEIGHT} stroke={colors.border} strokeWidth={1} strokeDasharray="3 3" />
            <SvgText x={x(today) + 4} y={11} fontSize={10} fontFamily={fonts.semibold} fill={colors.faint}>
              {t("today")}
            </SvgText>
            <Path d={line(pastV, 0)} fill="none" stroke={locked ? colors.faint : colors.navy} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            <Path d={line(center, today)} fill="none" stroke={accent} strokeWidth={2.5} strokeDasharray="6 4" strokeLinecap="round" />
            <Circle cx={x(total)} cy={y(end)} r={4.5} fill={accent} stroke={locked ? colors.faint : colors.navy} strokeWidth={2} />
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <View>
          <Text style={[styles.muted, { fontSize: 11 }]}>{t("Expected on {date}", { date: shortDate(endDay) })}</Text>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.text }}>{locked ? MASK : `≈${money(end, currency)}`}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[styles.muted, { fontSize: 11 }]}>{t("Likely range")}</Text>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
            {locked ? MASK : `${money(low[FORECAST_DAYS], currency)} – ${money(high[FORECAST_DAYS], currency)}`}
          </Text>
        </View>
      </View>
      <Text style={[styles.muted, { fontSize: 11 }]}>
        {t("Estimate from a simple trend model on Cardmarket 30-day averages. Not financial advice.")}
      </Text>
    </View>
  );
}

/** Позиція точки по осі X — за датою (0…1), бо демо щотижневе, а останні 30 днів — щоденні. */
function positionsOf(points: TimelinePoint[]): number[] {
  const first = Date.parse(points[0].day);
  const span = Math.max(1, Date.parse(points[points.length - 1].day) - first);
  return points.map((p) => (Date.parse(p.day) - first) / span);
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Рік щоденних точок. 30 днів: лінійна інтерполяція між avg30 (−30 дн.), avg7 (−7), avg1 (−1) і trend (сьогодні),
 *  а де є наш знімок Cardmarket у тій самій валюті — справжня ціна. Раніше −30 дн.: демо-блукання, що приходить в avg30. */
function buildTimeline(cardId: string, tr: CardmarketTrend, all: PriceSeries[]): TimelinePoint[] | null {
  const raw: [number, number | null][] = [[30, tr.avg30], [7, tr.avg7], [1, tr.avg1], [0, tr.trend]];
  const anchors = raw.filter((a): a is [number, number] => a[1] !== null && a[1] > 0);
  if (anchors.length < 2 || anchors[0][0] !== 30) return null;
  const at = (ago: number) => {
    const i = anchors.findIndex(([d]) => d <= ago);
    if (i <= 0) return anchors[Math.max(0, i)][1];
    const [d0, v0] = anchors[i - 1];
    const [d1, v1] = anchors[i];
    return v0 + ((v1 - v0) * (d0 - ago)) / (d0 - d1);
  };
  const snaps = new Map<string, number>();
  for (const s of all) {
    if (s.currency === tr.currency && s.source.startsWith("Cardmarket")) for (const p of s.points) snaps.set(p.day, p.market);
  }
  const now = Date.now();
  const out: TimelinePoint[] = [];
  // Демо: щотижневі точки від avg30 назад у минуле, кроки ±5% з легким дрейфом (рідкі точки — пунктир читається).
  // Зерно — id картки, тож графік не стрибає між відкриттями.
  const rand = seeded(cardId);
  const drift = (rand() - 0.5) * 0.03;
  let v = anchors[0][1];
  const demo: TimelinePoint[] = [];
  for (let ago = 37; ago <= YEAR; ago += 7) {
    v = Math.max(0.01, v * (1 - drift + (rand() - 0.5) * 0.1));
    demo.unshift({ day: isoDay(now - ago * DAY_MS), value: v, demo: true });
  }
  out.push(...demo);
  for (let ago = 30; ago >= 0; ago--) {
    const day = isoDay(now - ago * DAY_MS);
    out.push({ day, value: snaps.get(day) ?? at(ago), demo: false });
  }
  return out;
}

/** Детермінований генератор (mulberry32) із зерном від рядка. */
function seeded(key: string): () => number {
  let a = 0;
  for (let i = 0; i < key.length; i++) a = (Math.imul(a, 31) + key.charCodeAt(i)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function Legend({ demo }: { demo: boolean }) {
  const item = (dashed: boolean, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Svg width={22} height={6}>
        <Line x1={1} x2={21} y1={3} y2={3} stroke={dashed ? colors.faint : colors.navy} strokeWidth={2.5} strokeDasharray={dashed ? "5 4" : undefined} strokeLinecap="round" />
      </Svg>
      <Text style={[styles.muted, { fontSize: 11 }]}>{label}</Text>
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap" }}>
        {item(false, t("Cardmarket, last 30 days"))}
        {demo && item(true, t("Demo data"))}
      </View>
      {demo && <Text style={[styles.muted, { fontSize: 11 }]}>{t("Dashed line: demo data, not real prices. Real history fills in daily.")}</Text>}
    </View>
  );
}

/** Праворуч у шапці блоку Trader: без тарифу — кнопка «Unlock with Trader», з тарифом — тихий підпис. */
export function TraderGate({ locked, from }: { locked: boolean; from: string }) {
  if (!locked) return <Text style={[styles.muted, { fontSize: 12 }]}>Trader</Text>;
  return <UnlockButton tier="trader" from={from} />;
}

/** Золота кнопка із замком: відкриває пейвол одразу на потрібному тарифі. */
export function UnlockButton({ tier, from }: { tier: "pro" | "trader"; from: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/pro", params: { tier, from } })}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
    >
      <Ionicons name="lock-closed" size={13} color={colors.navyDark} />
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.navyDark }}>{tier === "pro" ? t("Unlock with Basic") : t("Unlock with Trader")}</Text>
    </Pressable>
  );
}

function pickSeries(all: PriceSeries[], currency: string): PriceSeries | null {
  const longest = (list: PriceSeries[]) => list.reduce<PriceSeries | null>((best, s) => (!best || s.points.length > best.points.length ? s : best), null);
  return longest(all.filter((s) => s.currency === currency)) ?? longest(all);
}

function trendPoints(tr: CardmarketTrend): { label: string; value: number }[] {
  const all: { label: string; value: number | null }[] = [
    { label: tk("30-day avg"), value: tr.avg30 },
    { label: tk("7-day avg"), value: tr.avg7 },
    { label: tk("1-day avg"), value: tr.avg1 },
    { label: tk("Trend"), value: tr.trend },
  ];
  return all.filter((b): b is { label: string; value: number } => b.value !== null);
}

function ChangeBadge({ change, locked }: { change: number; locked: boolean }) {
  const pct = Math.round(change * 100);
  const up = pct > 0;
  const flat = pct === 0; // «+0%» зеленим вводило б в оману — без змін показуємо нейтрально
  const color = locked || flat ? colors.faint : up ? colors.up : colors.down;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Ionicons name={locked ? "lock-closed" : flat ? "remove" : up ? "trending-up" : "trending-down"} size={locked ? 12 : 15} color={color} />
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color }}>{locked ? MASK : `${up ? "+" : ""}${pct}%`}</Text>
    </View>
  );
}

/** Лінійний графік у кольорах бренду: лінія navy, м'яка заливка blue, остання точка — gold.
 *  labels — точки стоять по центру колонок підписів (тренд 30/7/1 день); без них — щоденний ряд на всю ширину. */
function LineChart({
  values,
  labels,
  currency,
  locked,
  positions,
  days,
  dashedUntil = 0,
}: {
  values: number[];
  /** Дати точок (ISO) — для підказки з ціною за дотиком. */
  days?: string[];
  labels?: string[];
  currency?: string;
  locked: boolean;
  /** Частки ширини 0…1 для кожної точки; без них — рівномірно. */
  positions?: number[];
  /** Перші N точок — демо: малюємо пунктиром, у підказці — позначка «демо». */
  dashedUntil?: number;
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const gradientId = `fill-${useId().replace(/:/g, "")}`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 8; // щоб товста лінія й точки не обрізались по краях
  const n = values.length;
  const daily = !labels; // щоденний ряд: ціни на лініях сітки зліва й підказка за дотиком
  const left = daily ? AXIS_WIDTH : 0;
  const x = (i: number) =>
    labels ? ((i + 0.5) * width) / n : left + pad + (width - left - 2 * pad) * (positions ? positions[i] : i / Math.max(1, n - 1));
  const y = (v: number) => (max === min ? CHART_HEIGHT / 2 : pad + (CHART_HEIGHT - 2 * pad) * (1 - (v - min) / (max - min)));
  // Ціна, якій відповідає висота h (обернена до y): підписи ліній сітки.
  const valueAt = (h: number) => min + ((max - min) * (CHART_HEIGHT - pad - h)) / (CHART_HEIGHT - 2 * pad);
  const grid = max === min ? [0.5] : [0.25, 0.5, 0.75];
  const sel = picked !== null && picked < n ? picked : null; // після зміни періоду точок менше — стару позначку відкидаємо
  const pick = (lx: number) => {
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - lx) < Math.abs(x(best) - lx)) best = i;
    setPicked(best);
  };
  const touchable = daily && !locked;
  const path = (from: number, to: number) =>
    values
      .slice(from, to)
      .map((v, k) => `${k ? "L" : "M"}${x(from + k).toFixed(1)},${y(v).toFixed(1)}`)
      .join(" ");
  const line = path(0, n);
  // Пунктир до першої справжньої точки включно — щоб дві лінії зійшлися без розриву.
  const demoLine = dashedUntil > 0 ? path(0, Math.min(n, dashedUntil + 1)) : "";
  const realLine = dashedUntil > 0 ? path(Math.min(dashedUntil, n - 1), n) : line;
  const area = `${line} L${x(n - 1).toFixed(1)},${CHART_HEIGHT} L${x(0).toFixed(1)},${CHART_HEIGHT} Z`;
  const stroke = locked ? colors.faint : colors.navy;
  const dots = labels ? values.map((_, i) => i) : [n - 1];

  return (
    <View style={{ gap: 6 }}>
      <View
        style={{ height: CHART_HEIGHT }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => touchable}
        onMoveShouldSetResponder={() => touchable}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      >
        {/* pointerEvents none — дотики ловить обгортка, тож locationX рахується від її лівого краю. */}
        {width > 0 && (
          <View pointerEvents="none">
            <Svg width={width} height={CHART_HEIGHT}>
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={locked ? colors.faint : colors.blue} stopOpacity={0.35} />
                <Stop offset="1" stopColor={locked ? colors.faint : colors.blue} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {grid.map((f) => (
              <Line key={f} x1={left} x2={width} y1={CHART_HEIGHT * f} y2={CHART_HEIGHT * f} stroke={colors.border} strokeWidth={1} strokeDasharray="4 4" />
            ))}
            <Path d={area} fill={`url(#${gradientId})`} />
            {demoLine ? <Path d={demoLine} fill="none" stroke={colors.faint} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" /> : null}
            <Path d={realLine} fill="none" stroke={stroke} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {dots.map((i) => (
              <Circle key={i} cx={x(i)} cy={y(values[i])} r={4.5} fill={locked ? colors.faint : colors.gold} stroke={stroke} strokeWidth={2} />
            ))}
            {sel !== null && (
              <>
                <Line x1={x(sel)} x2={x(sel)} y1={0} y2={CHART_HEIGHT} stroke={colors.faint} strokeWidth={1} />
                <Circle cx={x(sel)} cy={y(values[sel])} r={5} fill={colors.gold} stroke={colors.navy} strokeWidth={2} />
              </>
            )}
            </Svg>
            {daily &&
              grid.map((f) => (
                <Text key={f} numberOfLines={1} style={[styles.muted, { position: "absolute", left: 0, width: AXIS_WIDTH - 4, top: CHART_HEIGHT * f - 7, fontSize: 10 }]}>
                  {locked ? MASK : axisMoney(valueAt(CHART_HEIGHT * f), currency)}
                </Text>
              ))}
          </View>
        )}
      </View>
      {labels ? (
        <View style={{ flexDirection: "row" }}>
          {labels.map((l, i) => (
            <View key={l} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.text }}>{locked ? MASK : money(values[i], currency)}</Text>
              <Text style={[styles.muted, { fontSize: 11, textAlign: "center" }]}>{l}</Text>
            </View>
          ))}
        </View>
      ) : (
        !locked && sel !== null ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.text }}>{money(values[sel], currency)}</Text>
            {days?.[sel] ? <Text style={[styles.muted, { fontSize: 11 }]}>{shortDate(days[sel])}</Text> : null}
            {sel < dashedUntil ? <Pill label={t("demo")} tone="muted" /> : null}
          </View>
        ) : (
          <Text style={[styles.muted, { fontSize: 11 }]}>{locked ? MASK : t("Tap the chart to see the price on a day")}</Text>
        )
      )}
    </View>
  );
}
