// Збережені картки (вішліст), картки з тегами і збережені сети — у Collection → Saved і на окремому екрані.
// category — лише картки й сети цієї гри (чипи ігор над списком); без неї — усе.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { CardGrid } from "./cards";
import { cardImage } from "./catalog";
import { t, tc, tn } from "./i18n";
import { TAGS, tagLabel, useMarks } from "./marks";
import { setKey, useSavedSets } from "./savedSets";
import { SavedSetTile } from "./sets";
import type { CardMark, CardTag, Category } from "./types";
import { Button, Chip, EmptyState, ErrorBox, Loading, styles } from "./ui";

type Filter = "saved" | "sets" | CardTag;

/** Бекенд зберігає повний URL (…/high.webp), каталог — базовий; приводимо до мініатюри. */
export function markImage(m: { image: string | null }): string | undefined {
  if (!m.image) return undefined;
  return m.image.endsWith(".webp") ? m.image.replace(/\/high\.webp$/, "/low.webp") : cardImage(m.image);
}

export function SavedList({ category }: { category?: Category }) {
  const { items, loaded, error } = useMarks();
  const sets = useSavedSets();
  // Без поля category — записи зі старих версій, це Pokémon.
  const setList = useMemo(() => [...sets.items.values()].filter((s) => !category || (s.category ?? "pokemon") === category), [sets.items, category]);
  const [filter, setFilter] = useState<Filter>("saved");
  const all = useMemo(() => [...items.values()].filter((m) => !category || (m.category ?? "pokemon") === category), [items, category]);
  const counts = useMemo(() => {
    const c = new Map<Filter, number>([["saved", all.filter((m) => m.saved).length]]);
    TAGS.forEach((tag) => c.set(tag.value, all.filter((m) => m.tags.includes(tag.value)).length));
    return c;
  }, [all]);
  const shown = all.filter((m: CardMark) => (filter === "saved" ? m.saved : filter !== "sets" && m.tags.includes(filter)));

  if (!loaded) return <Loading label={t("Loading saved cards…")} />;
  return (
    <View style={{ gap: 12 }}>
      {error && <ErrorBox message={error} />}
      {/* Один ряд з прокруткою, як чипи ігор вище: інакше фільтри займають пів екрана. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
        <Chip label={tc("filter", "Saved")} count={counts.get("saved") ?? 0} active={filter === "saved"} onPress={() => setFilter("saved")} />
        <Chip label={t("Sets")} count={setList.length} active={filter === "sets"} onPress={() => setFilter("sets")} />
        {TAGS.map((tag) => (
          <Chip key={tag.value} label={t(tag.label)} count={counts.get(tag.value) ?? 0} active={filter === tag.value} onPress={() => setFilter(tag.value)} />
        ))}
      </ScrollView>
      {filter === "sets" ? (
        setList.length === 0 ? (
          <EmptyState art="set" title={t("No saved sets yet")} text={t("Open a set and tap the bookmark to keep it here.")}>
            <Button title={t("Browse sets")} icon="layers-outline" variant="secondary" onPress={() => router.navigate("/sets")} />
          </EmptyState>
        ) : (
          <>
            <Text style={styles.muted}>{tn(setList.length, "{n} set", "{n} sets")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
              {setList.map((s) => (
                <SavedSetTile key={setKey(s.lang, s.set_id, s.category)} set={s} />
              ))}
            </View>
          </>
        )
      ) : shown.length === 0 ? (
        <EmptyState
          art={filter === "saved" ? "cards" : "search"}
          title={filter === "saved" ? t("No saved cards yet") : t("Nothing tagged “{tag}”", { tag: tagLabel(filter) })}
          text={
            filter === "saved"
              ? t("Tap the bookmark on any card to keep it here: your wishlist of cards to buy or pull.")
              : t("Open a card and add a tag. Friends see your tags on your profile, so they know what to trade.")
          }
        >
          <Button title={t("Find cards")} icon="search" variant="secondary" onPress={() => router.push("/search")} />
        </EmptyState>
      ) : (
        <>
          <Text style={styles.muted}>
            {tn(shown.length, "{n} card", "{n} cards")}
          </Text>
          <CardGrid
            layout="3"
            cards={shown.map((m) => ({
              key: m.card_id,
              cardId: m.card_id,
              name: m.name,
              image: markImage(m),
              subtitle: m.tags.length ? m.tags.map(tagLabel).join(", ") : (m.set_name ?? undefined),
              lang: m.image?.includes("/ja/") ? "ja" : "en",
            }))}
          />
        </>
      )}
    </View>
  );
}
