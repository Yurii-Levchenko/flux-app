// Market spread (тариф Trader): ринкова ціна картки на TCGplayer (США, USD) проти Cardmarket (Європа, EUR)
// в одній валюті з налаштувань — де дешевше купити, де дорожче продати і яка різниця. Дані справжні (ті самі,
// що в «Prices by source»), курс EUR→USD — з бекенду (GET /fx). Комісії майданчиків і доставку не враховуємо.
// Вигляд — дві колонки «Купити на → Продати на» і різниця в шапці, без смуг і плашок.
import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { sourceLabel } from "./categories";
import { convert, useMoney } from "./currency";
import { t } from "./i18n";
import { usePrefs } from "./prefs";
import { TraderGate } from "./PriceHistory";
import type { PricePoint } from "./types";
import { Card, colors, fonts, money, styles } from "./ui";

const MASK = "•••";
const BIG_GAP = 50; // %: така різниця частіше означає різний стан чи видання, ніж реальну можливість

type Side = { point: PricePoint; value: number };

export function MarketSpread({ raw }: { raw: PricePoint[] }) {
  const prefs = usePrefs();
  useMoney(); // курс прийшов — перемальовуємо
  const locked = prefs.plan !== "trader";
  const cur = prefs.currency;
  // Перерахунок EUR→USD від бекенду пропускаємо: порівнюємо справжні ціни двох ринків.
  const side = (prefix: string): Side | null => {
    const point = raw.find((p) => p.source.startsWith(prefix) && !p.source.includes("EUR→USD") && p.market);
    const value = point?.market ? convert(point.market, point.currency, cur) : null;
    return point && value ? { point, value } : null;
  };
  const tcg = side("TCGplayer");
  const cm = side("Cardmarket");
  if (!tcg || !cm) return null;

  const [buy, sell] = tcg.value <= cm.value ? [tcg, cm] : [cm, tcg];
  const diff = sell.value - buy.value;
  const pct = Math.round((diff / buy.value) * 100);
  const name = (s: Side) => sourceLabel(s.point.source);
  const variant = (s: Side) => (s.point.variant && s.point.variant !== "normal" ? s.point.variant : null);
  // Попереджаємо, лише коли обидва джерела назвали різні конкретні варіанти; «normal» у Cardmarket — це «за замовчуванням».
  const sameVariant = !variant(tcg) || !variant(cm) || variant(tcg) === variant(cm);

  const column = (s: Side, label: string, align: "flex-start" | "flex-end") => (
    <View style={{ flex: 1, alignItems: align, gap: 2 }}>
      <Text style={[styles.muted, { fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase" }]}>{label}</Text>
      <Text style={[styles.body, { fontFamily: fonts.bold }]} numberOfLines={1}>
        {name(s)}
      </Text>
      <Text style={{ fontFamily: fonts.black, fontSize: 22, color: locked ? colors.faint : colors.text }}>
        {locked ? MASK : `${s.point.currency === cur ? "" : "≈"}${money(s.value, cur)}`}
      </Text>
      {variant(s) ? <Text style={[styles.muted, { fontSize: 12 }]}>{variant(s)}</Text> : null}
    </View>
  );

  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={styles.h3}>{t("Market spread")}</Text>
        {locked ? (
          <TraderGate locked from="market-spread" />
        ) : (
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: pct > 0 ? colors.up : colors.faint }}>{`+${pct}%`}</Text>
        )}
      </View>
      <Text style={[styles.muted, { marginTop: -8 }]}>{t("The same card costs differently in the US and Europe. Buy where it's cheaper, sell where it's higher.")}</Text>

      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        {column(buy, t("Buy on"), "flex-start")}
        <Ionicons name="arrow-forward" size={18} color={colors.faint} style={{ marginTop: 40 }} />
        {column(sell, t("Sell on"), "flex-end")}
      </View>

      <Text style={[styles.muted, { fontSize: 12 }]}>
        {locked ? MASK : t("≈{diff} difference per card, before fees, shipping and import taxes.", { diff: money(diff, cur) })}
        {sameVariant ? "" : ` ${t("Sources price different printings of this card.")}`}
        {pct >= BIG_GAP ? ` ${t("A gap this big often means a different condition or edition — check listings before trading.")}` : ""}
      </Text>
    </Card>
  );
}
