// Картинка «Моя колекція коштує $X» для соцмереж (ICE 270). Фірмові кольори однакові у світлій і темній темі,
// бо картинка живе поза застосунком. Розмір 320×400 (4:5, як пост в Instagram); PNG на телефоні — 1080×1350.
import { Image } from "expo-image";
import { Text, View } from "react-native";

import { apiImage } from "./api";
import { t, tn } from "./i18n";
import type { PortfolioItem } from "./types";
import { fonts } from "./ui";

export const SHARE_WIDTH = 320;
export const SHARE_HEIGHT = 400;

const NAVY = "#1B4284";
const GOLD = "#F6C868";
const SKY = "#9DB9F2";
const GREEN = "#46C58E";
const RED = "#F07167";

/** Три найдорожчі картки з фото (без повторів) — для віяла на картинці. */
export function topCards(items: PortfolioItem[], n = 3): PortfolioItem[] {
  const seen = new Set<string>();
  return [...items]
    .filter((i) => i.image)
    .sort((a, b) => (b.total_value ?? -1) - (a.total_value ?? -1))
    .filter((i) => !seen.has(i.card_id) && seen.add(i.card_id))
    .slice(0, n);
}

type Props = {
  total: string;
  cards: number;
  pnl: string | null;
  pnlPct: number | null;
  top: PortfolioItem[];
  handle: string | null;
};

export function ShareCard({ total, cards, pnl, pnlPct, top, handle }: Props) {
  // Довга сума ($1,234,567.89) не має вилазити за край.
  const valueSize = total.length > 11 ? 34 : total.length > 8 ? 42 : 48;
  const up = (pnlPct ?? 0) >= 0;
  return (
    <View style={{ width: SHARE_WIDTH, height: SHARE_HEIGHT, backgroundColor: NAVY, overflow: "hidden", padding: 22 }}>
      {/* Фон: два м'які кола, без градієнтів (так їх однаково малює і телефон, і браузер). */}
      <View style={{ position: "absolute", width: 270, height: 270, borderRadius: 135, right: -100, top: -110, backgroundColor: "rgba(246,200,104,0.16)" }} />
      <View style={{ position: "absolute", width: 320, height: 320, borderRadius: 160, left: -130, bottom: -190, backgroundColor: "rgba(255,255,255,0.06)" }} />

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Image source={require("../assets/logo-icon.png")} style={{ width: 26, height: 26, borderRadius: 6 }} />
        <Text style={{ fontFamily: fonts.black, fontSize: 20, letterSpacing: -0.4 }}>
          <Text style={{ color: "#FFFFFF" }}>mint</Text>
          <Text style={{ color: SKY }}>binder</Text>
        </Text>
      </View>

      <Text style={{ marginTop: 18, fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 1.6, color: GOLD }}>
        {t("My collection is worth").toUpperCase()}
      </Text>
      <Text numberOfLines={1} style={{ fontFamily: fonts.black, fontSize: valueSize, color: "#FFFFFF", letterSpacing: -1, marginTop: 2 }}>
        {total}
      </Text>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
        <Tag text={tn(cards, "{n} card", "{n} cards")} color="#FFFFFF" />
        {pnl && pnlPct !== null && <Tag text={`${pnl} (${up ? "+" : ""}${pnlPct.toFixed(0)}%)`} color={up ? GREEN : RED} />}
      </View>

      <Fan cards={top} />

      <View style={{ position: "absolute", left: 22, right: 22, bottom: 18, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: "#FFFFFF" }}>{handle ? `@${handle}` : ""}</Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: SKY }}>{t("Know the value. Seize the moment.")}</Text>
      </View>
    </View>
  );
}

function Tag({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color }}>{text}</Text>
    </View>
  );
}

const CARD_W = 100;
const CARD_H = Math.round(CARD_W * 1.395); // пропорції картки TCG (63×88 мм)

/** Віяло з трьох карток: найдорожча посередині й попереду. */
function Fan({ cards }: { cards: PortfolioItem[] }) {
  // Порядок малювання: ліва, права, потім центральна — щоб вона лежала зверху.
  const slots = [
    { item: cards[1], dx: -82, dy: 16, rot: -11 },
    { item: cards[2], dx: 82, dy: 16, rot: 11 },
    { item: cards[0], dx: 0, dy: 0, rot: 0 },
  ];
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 196, alignItems: "center" }}>
      {slots.map((s, i) =>
        s.item ? (
          <View
            key={i}
            style={{
              position: "absolute",
              width: CARD_W,
              height: CARD_H,
              borderRadius: 8,
              overflow: "hidden",
              borderWidth: 2,
              borderColor: "rgba(255,255,255,0.85)",
              backgroundColor: "rgba(255,255,255,0.1)",
              transform: [{ translateX: s.dx }, { translateY: s.dy }, { rotate: `${s.rot}deg` }],
            }}
          >
            <Image source={{ uri: apiImage(s.item.image) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
          </View>
        ) : null,
      )}
    </View>
  );
}
