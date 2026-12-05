// Історія цін на сторінці картки (тариф Trader).
// 1) Тренд за 30 днів — середні ціни Cardmarket за 30 / 7 / 1 день і тренд (є одразу, з TCGdex).
// 2) Графік — наші щоденні знімки ціни (GET /price-history); історія росте з 05.12.2026, раніших даних немає.
// Графіки — лінійні (react-native-svg), у кольорах бренду. Без Trader видно лише сіру лінію без цифр і кнопку «Unlock»: дані справжні, але не прочитати.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useId, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { getPriceHistory } from "./api";
import { t, tk } from "./i18n";
import { usePrefs } from "./prefs";
import type { CardmarketTrend, PriceHistory as History, PriceSeries } from "./types";
import { Card, Chip, colors, fonts, money, shortDate, styles } from "./ui";

const PERIODS = [
  { label: tk("1W"), days: 7 },
  { label: tk("1M"), days: 30 },
  { label: tk("3M"), days: 90 },
  { label: tk("1Y"), days: 365 },
  { label: tk("All"), days: 0 },
] as const;
const CHART_HEIGHT = 110;
const MASK = "•••";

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
  const series = useMemo(() => pickSeries(history?.series ?? [], prefs.currency), [history, prefs.currency]);
  const points = useMemo(() => {
    if (!series) return [];
    if (!days) return series.points;
    const from = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    return series.points.filter((p) => p.day >= from);
  }, [series, days]);

  const trendLine = trend ? trendPoints(trend) : [];
  const change = trend?.trend && trend.avg30 ? (trend.trend - trend.avg30) / trend.avg30 : null;

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={styles.h3}>{t("Price history")}</Text>
        {locked ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/pro", params: { tier: "trader", from: "price-history" } })}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
          >
            <Ionicons name="lock-closed" size={13} color={colors.navyDark} />
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.navyDark }}>{t("Unlock with Trader")}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.muted, { fontSize: 12 }]}>Trader</Text>
        )}
      </View>

      {trendLine.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={styles.muted}>{t("Last 30 days · Cardmarket averages")}</Text>
            {change !== null && <ChangeBadge change={change} locked={locked} />}
          </View>
          <LineChart values={trendLine.map((b) => b.value)} labels={trendLine.map((b) => t(b.label))} currency={trend?.currency} locked={locked} />
        </View>
      )}

      <View style={{ gap: 8 }}>
        {/* Періоди — лише коли є з чого обирати: поки знімків менше двох, перемикачі нічого б не змінювали. */}
        {(series?.points.length ?? 0) >= 2 && (
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {PERIODS.map((p) => (
              <Chip key={p.label} label={t(p.label)} active={days === p.days} onPress={() => setDays(p.days)} />
            ))}
          </View>
        )}
        {!history ? (
          <Text style={styles.muted}>{t("Loading…")}</Text>
        ) : points.length >= 2 ? (
          <>
            <LineChart values={points.map((p) => p.market)} currency={series?.currency} locked={locked} />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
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
        {series && <Text style={[styles.muted, { fontSize: 11 }]}>{t("Daily market price · {source}", { source: series.source.replace(" (via TCGdex)", "") })}</Text>}
      </View>
    </Card>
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
function LineChart({ values, labels, currency, locked }: { values: number[]; labels?: string[]; currency?: string; locked: boolean }) {
  const [width, setWidth] = useState(0);
  const gradientId = `fill-${useId().replace(/:/g, "")}`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 8; // щоб товста лінія й точки не обрізались по краях
  const n = values.length;
  const x = (i: number) => (labels ? ((i + 0.5) * width) / n : pad + ((width - 2 * pad) * i) / Math.max(1, n - 1));
  const y = (v: number) => (max === min ? CHART_HEIGHT / 2 : pad + (CHART_HEIGHT - 2 * pad) * (1 - (v - min) / (max - min)));
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${CHART_HEIGHT} L${x(0).toFixed(1)},${CHART_HEIGHT} Z`;
  const stroke = locked ? colors.faint : colors.navy;
  const dots = labels ? values.map((_, i) => i) : [n - 1];

  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: CHART_HEIGHT }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={CHART_HEIGHT}>
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={locked ? colors.faint : colors.blue} stopOpacity={0.35} />
                <Stop offset="1" stopColor={locked ? colors.faint : colors.blue} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={width} y1={CHART_HEIGHT * f} y2={CHART_HEIGHT * f} stroke={colors.border} strokeWidth={1} strokeDasharray="4 4" />
            ))}
            <Path d={area} fill={`url(#${gradientId})`} />
            <Path d={line} fill="none" stroke={stroke} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {dots.map((i) => (
              <Circle key={i} cx={x(i)} cy={y(values[i])} r={4.5} fill={locked ? colors.faint : colors.gold} stroke={stroke} strokeWidth={2} />
            ))}
          </Svg>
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
        <Text style={[styles.muted, { fontSize: 11 }]}>
          {locked ? MASK : t("Low {low} · high {high}", { low: money(min, currency), high: money(max, currency) })}
        </Text>
      )}
    </View>
  );
}
