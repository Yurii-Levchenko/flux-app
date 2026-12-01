// Сет: лого, дата виходу, прогрес колекції і всі картки сету.
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { CardGrid } from "../../src/cards";
import { cardImage, getSet, setLogo, type Lang, type SetDetail } from "../../src/catalog";
import { ownedIds, useCollection } from "../../src/collection";
import { Card, ErrorBox, Loading, Segmented, colors, shortDate, styles } from "../../src/ui";

type Filter = "all" | "owned" | "missing";

export default function SetScreen() {
  const { id, lang: rawLang } = useLocalSearchParams<{ id: string; lang?: string }>();
  const lang: Lang = rawLang === "ja" ? "ja" : "en";
  const { data } = useCollection();
  const [set, setSet] = useState<SetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const load = () => {
    setError(null);
    getSet(lang, id).then(setSet, () => setError("Couldn't load this set."));
  };
  useEffect(load, [id, lang]);

  const owned = useMemo(() => (lang === "en" ? ownedIds(data) : new Set<string>()), [data, lang]);
  const cards = useMemo(() => {
    const all = set?.cards ?? [];
    if (filter === "owned") return all.filter((c) => owned.has(c.id));
    if (filter === "missing") return all.filter((c) => !owned.has(c.id));
    return all;
  }, [set, filter, owned]);

  const total = set ? set.cardCount.official || set.cardCount.total : 0;
  const have = set ? set.cards.filter((c) => owned.has(c.id)).length : 0;
  const logo = set ? setLogo(set) : undefined;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: set?.name ?? "Set" }} />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!set && !error && <Loading label="Loading cards…" />}
      {set && (
        <>
          <Card style={{ alignItems: "center", gap: 10, paddingVertical: 20 }}>
            {logo && <Image source={{ uri: logo }} style={{ width: "70%", height: 70 }} contentFit="contain" />}
            <Text style={[styles.h2, { textAlign: "center" }]}>{set.name}</Text>
            <Text style={styles.muted}>
              {[set.serie?.name, set.releaseDate ? shortDate(set.releaseDate) : null, `${total} cards`].filter(Boolean).join(" · ")}
            </Text>
            {lang === "en" && (
              <View style={{ width: "100%", gap: 6, marginTop: 4 }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
                  <View style={{ width: `${Math.min(100, (have / total) * 100)}%`, height: "100%", backgroundColor: have >= total ? colors.up : colors.gold }} />
                </View>
                <Text style={[styles.muted, { textAlign: "center" }]}>
                  {have}/{total} in your collection
                </Text>
              </View>
            )}
          </Card>
          {lang === "en" && (
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: set.cards.length },
                { value: "owned", label: "Owned", count: have },
                { value: "missing", label: "Missing", count: set.cards.length - have },
              ]}
            />
          )}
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
