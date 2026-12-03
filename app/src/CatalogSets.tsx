// «Сети» для категорій з нашого бекенду (One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG; спорт — CardSight AI).
// Пошук за назвою; для спорту — фільтр за видом спорту. Стани: завантаження, порожньо, помилка джерела з повтором.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { listCatalogSets } from "./api";
import { catalogError, categoryLabel } from "./categories";
import { t, tn } from "./i18n";
import type { CatalogSet, Category } from "./types";
import { Button, Chip, EmptyState, ErrorBox, Loading, SearchField, colors, shortDate, styles } from "./ui";

const PAGE = 40;

export function CatalogSets({ category, chips }: { category: Category; chips: ReactNode }) {
  const [sets, setSets] = useState<CatalogSet[] | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [query, setQuery] = useState("");
  const [sport, setSport] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const load = () => {
    setSets(null);
    setError(null);
    listCatalogSets(category).then(
      (r) => {
        setSets(r.sets);
        setSource(r.source);
      },
      (e) => setError(catalogError(e, t("Couldn't load sets. Check your connection."))),
    );
  };
  useEffect(() => {
    setQuery("");
    setSport(null);
    setLimit(PAGE);
    load();
  }, [category]);

  const sports = useMemo(() => [...new Set((sets ?? []).map((s) => s.series).filter((s): s is string => !!s))], [sets]);
  const shown = useMemo(() => {
    let list = sets ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((s) => s.name.toLowerCase().includes(q) || (s.year ?? "").includes(q));
    if (sport) list = list.filter((s) => s.series === sport);
    return list;
  }, [sets, query, sport]);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {chips}
      <SearchField value={query} onChangeText={setQuery} placeholder={t("Search sets")} />
      {category === "sports" && sports.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label={t("All")} active={!sport} onPress={() => setSport(null)} />
          {sports.map((s) => (
            <Chip key={s} label={t(s)} active={sport === s} onPress={() => setSport(sport === s ? null : s)} />
          ))}
        </ScrollView>
      )}

      {error && <ErrorBox message={error.message} onRetry={error.retry ? load : undefined} />}
      {!sets && !error && <Loading label={t("Loading sets…")} />}
      {sets && shown.length === 0 && (
        <EmptyState
          art="search"
          title={sets.length ? t("No sets match") : t("No sets yet")}
          text={sets.length ? t("Try another name.") : t("The source has no sets for {category} right now.", { category: categoryLabel(category) })}
        />
      )}
      {sets && shown.length > 0 && (
        <Text style={styles.muted}>
          {tn(shown.length, "{n} set", "{n} sets")}
          {source ? ` · ${t("data: {source}", { source })}` : ""}
        </Text>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
        {shown.slice(0, limit).map((s) => (
          <CatalogSetTile key={s.id} set={s} />
        ))}
      </View>
      {shown.length > limit && <Button title={t("Show more sets")} variant="secondary" onPress={() => setLimit((l) => l + PAGE)} />}
    </ScrollView>
  );
}

function CatalogSetTile({ set }: { set: CatalogSet }) {
  const when = set.release_date ? shortDate(set.release_date) : set.year;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/set/[id]", params: { id: set.id, category: set.category, name: set.name } })}
      style={({ pressed }) => [styles.card, { width: "48.5%", alignItems: "center", gap: 8, paddingVertical: 14 }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ height: 52, width: "100%", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={set.category === "sports" ? "trophy-outline" : "albums-outline"} size={30} color={colors.steel} />
      </View>
      <Text style={[styles.h3, { textAlign: "center", fontSize: 14 }]} numberOfLines={2}>
        {set.name}
      </Text>
      <Text style={[styles.muted, { fontSize: 12, textAlign: "center" }]} numberOfLines={1}>
        {[set.series ? t(set.series) : null, when, set.card_count ? tn(set.card_count, "{n} card", "{n} cards") : null].filter(Boolean).join(" · ")}
      </Text>
    </Pressable>
  );
}
