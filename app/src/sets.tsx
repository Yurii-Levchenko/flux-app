// Плитка сету: лого, назва, прогрес колекції; закладка, якщо сет збережено.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { setLogo, type Lang, type SetBrief } from "./catalog";
import { categoryLabel } from "./categories";
import { t, tn } from "./i18n";
import { ApiError } from "./api";
import { setKey, toggleSavedSet, useSavedSets, type SetRef } from "./savedSets";
import { toast } from "./toast";
import type { SavedSet } from "./types";
import { IconButton, colors, fonts, styles } from "./ui";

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

/** Закладка в шапці сету: зберегти — сет з'явиться в Сетах → «Збережені» і в Колекції → «Збережені». */
export function SaveSetButton({ set }: { set: SetRef }) {
  const { items } = useSavedSets();
  const saved = items.has(setKey(set.lang, set.setId, set.category));
  return (
    <IconButton
      icon={saved ? "bookmark" : "bookmark-outline"}
      label={saved ? t("Remove set from saved") : t("Save set")}
      onPress={() =>
        toggleSavedSet(set).then(
          (now) => toast(now ? t("Set saved. Find it in Sets → Saved.") : t("Set removed from saved.")),
          (e) => toast(e instanceof ApiError ? e.message : t("Couldn't save the set.")),
        )
      }
    />
  );
}

export function SavedBadge() {
  return (
    <View accessibilityLabel={t("Saved")} style={{ position: "absolute", top: 8, right: 8 }}>
      <Ionicons name="bookmark" size={16} color={colors.navy} />
    </View>
  );
}

/** Код для плитки без лого: «OP01: Romance Dawn» → OP01, інакше ініціали назви (як set_code на бекенді). */
export function nameCode(name: string): string {
  const lead = name.toUpperCase().match(/^([A-Z]{1,4}-?\d{1,3}(?:-[A-Z]{1,4}\d{1,3})?)\b/);
  if (lead) return lead[1];
  return name.split(/[\s:&/-]+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 4).map((w) => w[0].toUpperCase()).join("") || "SET";
}

/** Плитка збереженого сету (Колекція → Збережені → Сети): лого й назва з того, що зберегли. */
export function SavedSetTile({ set }: { set: SavedSet }) {
  const category = set.category ?? "pokemon";
  const pokemon = category === "pokemon";
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/set/[id]",
          params: pokemon ? { id: set.set_id, lang: set.lang } : { id: set.set_id, category, name: set.name },
        })
      }
      style={({ pressed }) => [styles.card, { width: "48.5%", alignItems: "center", gap: 8, paddingVertical: 14 }, pressed && { opacity: 0.85 }]}
    >
      <SavedBadge />
      <View style={{ height: 52, width: "100%", alignItems: "center", justifyContent: "center" }}>
        {set.logo ? (
          <Image
            source={{ uri: set.logo }}
            style={{ width: "88%", height: 52 }}
            contentFit="contain"
            transition={150}
            tintColor={category === "magic" ? colors.steel : undefined}
          />
        ) : (
          <Text style={{ fontFamily: fonts.black, fontSize: 22, color: colors.steel }} numberOfLines={1}>
            {pokemon ? set.set_id.toUpperCase() : nameCode(set.name)}
          </Text>
        )}
      </View>
      <Text style={[styles.h3, { textAlign: "center", fontSize: 14 }]} numberOfLines={2}>
        {set.name}
      </Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{pokemon ? (set.lang === "ja" ? "JP" : "EN") : categoryLabel(category)}</Text>
    </Pressable>
  );
}
