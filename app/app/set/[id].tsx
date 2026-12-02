// Сет: лого, дата виходу, прогрес колекції, пошук по картках сету (назва або номер) і фільтри.
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { CardGrid } from "../../src/cards";
import { cardImage, getSet, setLogo, type Lang, type SetDetail } from "../../src/catalog";
import { ownedIds, useCollection } from "../../src/collection";
import { t, tn } from "../../src/i18n";
import { useMarks } from "../../src/marks";
import { Card, Chip, EmptyState, ErrorBox, Loading, SearchField, Segmented, colors, shortDate, styles } from "../../src/ui";

type Filter = "all" | "owned" | "missing";

export default function SetScreen() {
  const { id, lang: rawLang } = useLocalSearchParams<{ id: string; lang?: string }>();
  const lang: Lang = rawLang === "ja" ? "ja" : "en";
  const { data } = useCollection();
  const [set, setSet] = useState<SetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const marks = useMarks().items;

  const load = () => {
    setError(null);
    getSet(lang, id).then(setSet, () => setError(t("Couldn't load this set.")));
  };
  useEffect(load, [id, lang]);

  const owned = useMemo(() => (lang === "en" ? ownedIds(data) : new Set<string>()), [data, lang]);
  const cards = useMemo(() => {
    let list = set?.cards ?? [];
    if (filter === "owned") list = list.filter((c) => owned.has(c.id));
    if (filter === "missing") list = list.filter((c) => !owned.has(c.id));
    if (savedOnly) list = list.filter((c) => marks.has(c.id));
    // «25», «#25», «025» — шукаємо за номером; інакше — за назвою.
    const q = query.trim().toLowerCase().replace(/^#/, "");
    if (q) {
      const num = /^\d+$/.test(q) ? String(Number(q)) : null;
      list = list.filter((c) => c.name.toLowerCase().includes(q) || c.localId.toLowerCase() === q || (num !== null && c.localId.replace(/^0+/, "") === num));
    }
    return list;
  }, [set, filter, owned, query, savedOnly, marks]);
  const marked = set ? set.cards.filter((c) => marks.has(c.id)).length : 0;

  const total = set ? set.cardCount.official || set.cardCount.total : 0;
  const have = set ? set.cards.filter((c) => owned.has(c.id)).length : 0;
  const logo = set ? setLogo(set) : undefined;
  const setSize = set?.cards.length ?? 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: set?.name ?? t("Set") }} />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!set && !error && <Loading label={t("Loading cards…")} />}
      {set && (
        <>
          <Card style={{ alignItems: "center", gap: 10, paddingVertical: 20 }}>
            {logo && <Image source={{ uri: logo }} style={{ width: "70%", height: 70 }} contentFit="contain" />}
            <Text style={[styles.h2, { textAlign: "center" }]}>{set.name}</Text>
            <Text style={styles.muted}>
              {[set.serie?.name, set.releaseDate ? shortDate(set.releaseDate) : null, tn(total, "{n} card", "{n} cards")].filter(Boolean).join(" · ")}
            </Text>
            {lang === "en" && (
              <View style={{ width: "100%", gap: 6, marginTop: 4 }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
                  <View style={{ width: `${Math.min(100, (have / total) * 100)}%`, height: "100%", backgroundColor: have >= total ? colors.up : colors.gold }} />
                </View>
                <Text style={[styles.muted, { textAlign: "center" }]}>
                  {t("{have}/{total} in your collection", { have, total })}
                </Text>
              </View>
            )}
          </Card>
          {lang === "en" && (
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: t("All"), count: set.cards.length },
                { value: "owned", label: t("Owned"), count: have },
                { value: "missing", label: t("Missing"), count: set.cards.length - have },
              ]}
            />
          )}
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={tn(setSize, "Search {n} card by name or #", "Search {n} cards by name or #")}
          />
          {marked > 0 && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Chip label={t("Saved & tagged · {n}", { n: marked })} active={savedOnly} onPress={() => setSavedOnly((v) => !v)} />
            </View>
          )}
          {cards.length === 0 && <EmptyState art="search" title={t("No cards match")} text={t("Try a different name or card number.")} />}
          <CardGrid
            layout="3"
            cards={cards.map((c) => ({
              key: c.id,
              cardId: c.id,
              name: c.name,
              image: cardImage(c.image),
              subtitle: `#${c.localId}`,
              owned: owned.has(c.id),
              lang,
            }))}
          />
        </>
      )}
    </ScrollView>
  );
}
