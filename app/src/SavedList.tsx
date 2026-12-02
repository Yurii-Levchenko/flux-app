// Збережені картки (вішліст) і картки з тегами — у Collection → Saved і на окремому екрані.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";

import { CardGrid } from "./cards";
import { cardImage } from "./catalog";
import { t, tn } from "./i18n";
import { TAGS, tagLabel, useMarks } from "./marks";
import type { CardMark, CardTag } from "./types";
import { Button, Chip, EmptyState, ErrorBox, Loading, styles } from "./ui";

type Filter = "saved" | CardTag;

/** Бекенд зберігає повний URL (…/high.webp), каталог — базовий; приводимо до мініатюри. */
export function markImage(m: { image: string | null }): string | undefined {
  if (!m.image) return undefined;
  return m.image.endsWith(".webp") ? m.image.replace(/\/high\.webp$/, "/low.webp") : cardImage(m.image);
}

export function SavedList() {
  const { items, loaded, error } = useMarks();
  const [filter, setFilter] = useState<Filter>("saved");
  const all = useMemo(() => [...items.values()], [items]);
  const counts = useMemo(() => {
    const c = new Map<Filter, number>([["saved", all.filter((m) => m.saved).length]]);
    TAGS.forEach((tag) => c.set(tag.value, all.filter((m) => m.tags.includes(tag.value)).length));
    return c;
  }, [all]);
  const shown = all.filter((m: CardMark) => (filter === "saved" ? m.saved : m.tags.includes(filter)));

  if (!loaded) return <Loading label={t("Loading saved cards…")} />;
  return (
    <View style={{ gap: 12 }}>
      {error && <ErrorBox message={error} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Chip label={t("Saved · {n}", { n: counts.get("saved") ?? 0 })} active={filter === "saved"} onPress={() => setFilter("saved")} />
        {TAGS.map((tag) => (
          <Chip key={tag.value} label={`${t(tag.label)} · ${counts.get(tag.value) ?? 0}`} active={filter === tag.value} onPress={() => setFilter(tag.value)} />
        ))}
      </View>
      {shown.length === 0 ? (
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
              subtitle: m.tags.length ? m.tags.map(tagLabel).join(" · ") : (m.set_name ?? undefined),
              lang: m.image?.includes("/ja/") ? "ja" : "en",
            }))}
          />
        </>
      )}
    </View>
  );
}
