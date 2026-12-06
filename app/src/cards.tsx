// Сітка карток (2 або 3 в ряд) і список — для колекції, пошуку і сетів.
// У правому верхньому куті — «є в колекції» і значки тегів картки (шукаю, продаю, обміняю…).
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { TagIcons } from "./CardFilters";
import { useMarks } from "./marks";
import type { CardTag, Category } from "./types";
import { colors, fonts, styles } from "./ui";

export type Layout = "2" | "3" | "list";

export type TileCard = {
  key: string;
  cardId: string;
  name: string;
  image?: string;
  subtitle?: string;
  number?: string; // для заглушки без фото
  price?: string;
  badge?: string; // напр. PSA 10
  owned?: boolean;
  dim?: boolean; // картки, якої ще немає в колекції (сет)
  lang?: "en" | "ja";
  category?: Category; // не Pokémon — ціни й дані картки з бекенду (One Piece, Magic…, спорт)
};

const RATIO = 1.395; // пропорції покемон-картки 63×88 мм

export function CardGrid({ cards, layout = "3" }: { cards: TileCard[]; layout?: Layout }) {
  const marks = useMarks().items;
  const tagsOf = (c: TileCard): CardTag[] => marks.get(c.cardId)?.tags ?? [];
  if (layout === "list") {
    return (
      <View style={styles.listGroup}>
        {cards.map((c, i) => (
          <Pressable
            key={c.key}
            onPress={() => open(c)}
            style={({ pressed }) => [
              { flexDirection: "row", alignItems: "center", gap: 12, padding: 10 },
              i < cards.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
              pressed && { backgroundColor: colors.surfaceAlt },
            ]}
          >
            <Thumb card={c} width={44} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={[styles.h3, { flexShrink: 1 }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <TagIcons tags={tagsOf(c)} size={16} row />
              </View>
              {c.subtitle && (
                <Text style={styles.muted} numberOfLines={1}>
                  {c.subtitle}
                </Text>
              )}
            </View>
            {c.price && <Text style={[styles.h3, { color: colors.navy }]}>{c.price}</Text>}
            <Ionicons name="chevron-forward" size={16} color={colors.faint} />
          </Pressable>
        ))}
      </View>
    );
  }
  const width = layout === "2" ? "48.5%" : "31.6%";
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, rowGap: 14 }}>
      {cards.map((c) => (
        <Pressable key={c.key} onPress={() => open(c)} style={({ pressed }) => [{ width }, pressed && { opacity: 0.8 }]}>
          <Thumb card={c} tags={tagsOf(c)} />
          <Text style={[styles.muted, { fontSize: 11, marginTop: 6 }]} numberOfLines={1}>
            {c.subtitle}
          </Text>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.text }} numberOfLines={1}>
            {c.name}
          </Text>
          {/* Ціна не на фото (Magic) — окремим рядком під назвою, а не «$12 · сет». */}
          {!priceOnImage(c) && c.price ? (
            <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.navy }} numberOfLines={1}>
              {c.price}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

function Thumb({ card, width, tags = [] }: { card: TileCard; width?: number; tags?: CardTag[] }) {
  const [failed, setFailed] = useState(false); // фото не завантажилось — та сама заглушка, що й без фото
  return (
    <View style={{ width: width ?? "100%", aspectRatio: 1 / RATIO }}>
      {card.image && !failed ? (
        <Image
          onError={() => setFailed(true)}
          source={{ uri: card.image }}
          style={{ width: "100%", height: "100%", borderRadius: width ? 4 : 8, opacity: card.dim ? 0.35 : 1 }}
          // Фото з інших джерел не обрізаємо (правила Scryfall: копірайт і підпис художника лишаються видимими).
          contentFit={card.category && card.category !== "pokemon" ? "contain" : "cover"}
          transition={150}
          recyclingKey={card.key}
        />
      ) : width ? (
        <View style={{ flex: 1, borderRadius: 4, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="image-outline" size={16} color={colors.faint} />
        </View>
      ) : (
        // Джерело без фото (JustTCG): акуратна заглушка з назвою і номером, як «рамка» картки.
        <View style={{ flex: 1, borderRadius: 8, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", padding: 8, gap: 4 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, color: colors.steel, textAlign: "center" }} numberOfLines={4}>
            {card.name}
          </Text>
          {card.number && <Text style={{ fontFamily: fonts.black, fontSize: 11, color: colors.faint }}>{card.number}</Text>}
        </View>
      )}
      {!width && card.price && priceOnImage(card) && (
        <View style={{ position: "absolute", bottom: 6, alignSelf: "center", backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 11, color: colors.navyDark }}>{card.price}</Text>
        </View>
      )}
      {!width && card.badge && (
        <View style={{ position: "absolute", top: 6, left: 6, backgroundColor: colors.hero, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 10, color: colors.gold }}>{card.badge}</Text>
        </View>
      )}
      {!width && (card.owned || tags.length > 0) && (
        <View style={{ position: "absolute", top: 6, right: 6, gap: 3, alignItems: "center" }}>
          {card.owned && (
            <View style={{ backgroundColor: colors.up, borderRadius: 10, width: 20, height: 20, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="checkmark" size={13} color="#FFFFFF" />
            </View>
          )}
          <TagIcons tags={tags} />
        </View>
      )}
    </View>
  );
}

/** Scryfall забороняє закривати копірайт і ім'я художника внизу картки Magic: ціну пишемо під фото, а не на ньому. */
function priceOnImage(c: TileCard) {
  return !(c.category === "magic" && c.image);
}

function open(c: TileCard) {
  const params =
    c.category && c.category !== "pokemon" ? { id: c.cardId, category: c.category } : c.lang === "ja" ? { id: c.cardId, lang: "ja" } : { id: c.cardId };
  router.push({ pathname: "/card/[id]", params });
}
