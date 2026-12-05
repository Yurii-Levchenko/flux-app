// Market spread (тариф Trader): ринкова ціна картки на TCGplayer (США, USD) проти Cardmarket (Європа, EUR)
// в одній валюті з налаштувань — де дешевше купити, де дорожче продати і яка різниця. Дані справжні (ті самі,
// що в «Prices by source»), курс EUR→USD — з бекенду (GET /fx). Комісії майданчиків і доставку не враховуємо.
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
  // Варіант не вказано (Cardmarket часто без нього) — не знаємо, тож і не попереджаємо.
  const sameVariant = !tcg.point.variant || !cm.point.variant || tcg.point.variant === cm.point.variant;

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={styles.h3}>{t("Market spread")}</Text>
        <TraderGate locked={locked} from="market-spread" />
      </View>

      {[buy, sell].map((s, i) => (
        <View key={s.point.source} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={[styles.body, { flexShrink: 1 }]}>
              {name(s)}
              {variant(s) ? <Text style={styles.muted}> · {variant(s)}</Text> : null}
            </Text>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
              {locked ? MASK : `${s.point.currency === cur ? "" : "≈"}${money(s.value, cur)}`}
            </Text>
          </View>
          {/* Смуга — частка від дорожчої ціни: різницю видно одразу. */}
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" }}>
            <View
              style={{
                width: `${Math.max(4, (s.value / sell.value) * 100)}%`,
                height: "100%",
                borderRadius: 4,
                backgroundColor: locked ? colors.faint : i === 0 ? colors.up : colors.gold,
              }}
            />
          </View>
        </View>
      ))}

      <View style={{ backgroundColor: colors.border, borderRadius: 12, padding: 12, gap: 2 }}>
        <Text style={[styles.body, { fontFamily: fonts.extrabold }]}>
          {locked ? MASK : t("Buy on {buy}, sell on {sell}", { buy: name(buy), sell: name(sell) })}
        </Text>
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 20, color: locked ? colors.faint : colors.up }}>
          {locked ? MASK : `+${pct}% · ≈${money(diff, cur)}`}
        </Text>
      </View>

      <Text style={[styles.muted, { fontSize: 11 }]}>
        {t("Market prices before fees, shipping and import taxes. Euro prices are converted at the app's exchange rate.")}
        {sameVariant ? "" : ` ${t("Sources price different printings of this card.")}`}
        {pct >= BIG_GAP ? ` ${t("A gap this big often means a different condition or edition — check listings before trading.")}` : ""}
      </Text>
    </Card>
  );
}
