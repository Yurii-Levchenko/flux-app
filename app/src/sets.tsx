// Плитка сету: лого, назва, прогрес колекції; закладка, якщо сет збережено.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { setLogo, type Lang, type SetBrief } from "./catalog";
import { t, tn } from "./i18n";
import { setKey, useSavedSets } from "./savedSets";
import type { SavedSet } from "./types";
import { colors, fonts, styles } from "./ui";

export function SetTile({ set, owned, lang }: { set: SetBrief; owned: number; lang: Lang }) {
  const total = set.cardCount.official || set.cardCount.total;
  const pct = Math.min(1, owned / total);
  const logo = setLogo(set);
  const saved = useSavedSets().items.has(setKey(lang, set.id));
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/set/[id]", params: { id: set.id, lang } })}
      style={({ pressed }) => [styles.card, { width: "48.5%", alignItems: "center", gap: 8, paddingVertical: 14 }, pressed && { opacity: 0.85 }]}
    >
      {saved && <SavedBadge />}
      <View style={{ height: 52, width: "100%", alignItems: "center", justifyContent: "center" }}>
        {logo ? (
          <Image source={{ uri: logo }} style={{ width: "88%", height: 52 }} contentFit="contain" transition={150} />
        ) : (
          <Text style={{ fontFamily: fonts.black, fontSize: 22, color: colors.steel }}>{set.id.toUpperCase()}</Text>
        )}
      </View>
      <Text style={[styles.h3, { textAlign: "center", fontSize: 14 }]} numberOfLines={2}>
        {set.name}
      </Text>
      {owned > 0 ? (
        <View style={{ width: "100%", gap: 4 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
            <View style={{ width: `${pct * 100}%`, height: "100%", backgroundColor: pct >= 1 ? colors.up : colors.gold }} />
          </View>
          <Text style={[styles.muted, { textAlign: "center", fontSize: 12 }]}>
            {t("{owned}/{total} collected", { owned, total })}
          </Text>
        </View>
      ) : (
        <Text style={[styles.muted, { fontSize: 12 }]}>{tn(total, "{n} card", "{n} cards")}</Text>
      )}
    </Pressable>
  );
}

function SavedBadge() {
  return (
    <View accessibilityLabel={t("Saved")} style={{ position: "absolute", top: 8, right: 8 }}>
      <Ionicons name="bookmark" size={16} color={colors.navy} />
    </View>
  );
}

/** Плитка збереженого сету (Колекція → Збережені → Сети): лого й назва з того, що зберегли. */
export function SavedSetTile({ set }: { set: SavedSet }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/set/[id]", params: { id: set.set_id, lang: set.lang } })}
      style={({ pressed }) => [styles.card, { width: "48.5%", alignItems: "center", gap: 8, paddingVertical: 14 }, pressed && { opacity: 0.85 }]}
    >
      <SavedBadge />
      <View style={{ height: 52, width: "100%", alignItems: "center", justifyContent: "center" }}>
        {set.logo ? (
          <Image source={{ uri: set.logo }} style={{ width: "88%", height: 52 }} contentFit="contain" transition={150} />
        ) : (
          <Text style={{ fontFamily: fonts.black, fontSize: 22, color: colors.steel }}>{set.set_id.toUpperCase()}</Text>
        )}
      </View>
      <Text style={[styles.h3, { textAlign: "center", fontSize: 14 }]} numberOfLines={2}>
        {set.name}
      </Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{set.lang === "ja" ? "JP" : "EN"}</Text>
    </Pressable>
  );
}
