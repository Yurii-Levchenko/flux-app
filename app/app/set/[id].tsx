// Сет: лого, дата виходу, прогрес колекції, пошук по картках сету (назва або номер) і фільтри
// (сортування, лише збережені, теги) у шторці; активні фільтри — «таблетки» з ✕ під пошуком.
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { FilterButton, TagChips } from "../../src/CardFilters";
import { CardGrid } from "../../src/cards";
import { ApiError } from "../../src/api";
import { cardImage, getSet, setLogo, type Lang, type SetDetail } from "../../src/catalog";
import { CatalogSetView } from "../../src/CatalogSetView";
import { asCategory } from "../../src/categories";
import { ownedIds, useCollection } from "../../src/collection";
import { t, tn } from "../../src/i18n";
import { tagLabel, useMarks } from "../../src/marks";
import { setKey, toggleSavedSet, useSavedSets } from "../../src/savedSets";
import { Sheet } from "../../src/Sheet";
import { toast } from "../../src/toast";
import type { CardTag } from "../../src/types";
import { Card, Chip, EmptyState, ErrorBox, HeaderAction, IconButton, Loading, SearchField, SectionLabel, Segmented, colors, shortDate, styles } from "../../src/ui";

type Owned = "all" | "owned" | "missing";
type Sort = "number" | "name";
type Filters = { sort: Sort; savedOnly: boolean; tags: CardTag[] };
const NONE: Filters = { sort: "number", savedOnly: false, tags: [] };
const activeCount = (f: Filters) => (f.sort !== "number" ? 1 : 0) + (f.savedOnly ? 1 : 0) + f.tags.length;

const byNumber = (a: string, b: string) => {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  return Number.isNaN(na) || Number.isNaN(nb) || na === nb ? a.localeCompare(b) : na - nb;
};

export default function SetScreen() {
  const { id, lang, category, name } = useLocalSearchParams<{ id: string; lang?: string; category?: string; name?: string }>();
  const cat = asCategory(category);
  // One Piece, Magic, Yu-Gi-Oh!, Lorcana, спорт — з нашого бекенду; Pokémon — з TCGdex, як і раніше.
  if (cat !== "pokemon") return <CatalogSetView id={id} category={cat} name={name} />;
  return <PokemonSet id={id} lang={lang === "ja" ? "ja" : "en"} />;
}

function PokemonSet({ id, lang }: { id: string; lang: Lang }) {
  const { data } = useCollection();
  const [set, setSet] = useState<SetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owned, setOwned] = useState<Owned>("all");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NONE);
  const [draft, setDraft] = useState<Filters>(NONE);
  const [sheet, setSheet] = useState(false);
  const marks = useMarks().items;

  const load = () => {
    setError(null);
    getSet(lang, id).then(setSet, () => setError(t("Couldn't load this set.")));
  };
  useEffect(load, [id, lang]);

  const ownedSet = useMemo(
    () => (lang === "en" ? ownedIds(data && { ...data, items: data.items.filter((i) => (i.category ?? "pokemon") === "pokemon") }) : new Set<string>()),
    [data, lang],
  );
  const cards = useMemo(() => {
    let list = set?.cards ?? [];
    if (owned === "owned") list = list.filter((c) => ownedSet.has(c.id));
    if (owned === "missing") list = list.filter((c) => !ownedSet.has(c.id));
    if (filters.savedOnly) list = list.filter((c) => marks.get(c.id)?.saved);
    if (filters.tags.length) list = list.filter((c) => marks.get(c.id)?.tags.some((tag) => filters.tags.includes(tag)));
    // «25», «#25», «025» — шукаємо за номером; інакше — за назвою.
    const q = query.trim().toLowerCase().replace(/^#/, "");
    if (q) {
      const num = /^\d+$/.test(q) ? String(Number(q)) : null;
      list = list.filter((c) => c.name.toLowerCase().includes(q) || c.localId.toLowerCase() === q || (num !== null && c.localId.replace(/^0+/, "") === num));
    }
    return [...list].sort((a, b) => (filters.sort === "name" ? a.name.localeCompare(b.name) : byNumber(a.localId, b.localId)));
  }, [set, owned, ownedSet, query, filters, marks]);

  // Скільки карток сету має кожен тег / збережено — показуємо в шторці.
  const counts = useMemo(() => {
    const tags = new Map<CardTag, number>();
    let saved = 0;
    for (const c of set?.cards ?? []) {
      const m = marks.get(c.id);
      if (!m) continue;
      if (m.saved) saved += 1;
      m.tags.forEach((tag) => tags.set(tag, (tags.get(tag) ?? 0) + 1));
    }
    return { tags, saved };
  }, [set, marks]);

  const total = set ? set.cardCount.official || set.cardCount.total : 0;
  const have = set ? set.cards.filter((c) => ownedSet.has(c.id)).length : 0;
  const logo = set ? setLogo(set) : undefined;
  const setSize = set?.cards.length ?? 0;
  const n = activeCount(filters);

  const toggleDraftTag = (tag: CardTag) =>
    setDraft((d) => ({ ...d, tags: d.tags.includes(tag) ? d.tags.filter((x) => x !== tag) : [...d.tags, tag] }));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: set?.name ?? t("Set"),
          headerRight: () => (set ? <HeaderAction><SaveSetButton set={set} lang={lang} /></HeaderAction> : null),
        }}
      />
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
            <Segmented<Owned>
              value={owned}
              onChange={setOwned}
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
            right={
              <FilterButton
                count={n}
                onPress={() => {
                  setDraft(filters);
                  setSheet(true);
                }}
              />
            }
          />
          {n > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {filters.sort === "name" && <Chip label={`${t("Name A–Z")} ✕`} active onPress={() => setFilters({ ...filters, sort: "number" })} />}
              {filters.savedOnly && <Chip label={`${t("Saved only")} ✕`} active onPress={() => setFilters({ ...filters, savedOnly: false })} />}
              {filters.tags.map((tag) => (
                <Chip key={tag} label={`${tagLabel(tag)} ✕`} active onPress={() => setFilters({ ...filters, tags: filters.tags.filter((x) => x !== tag) })} />
              ))}
              <Chip label={t("Clear all")} onPress={() => setFilters(NONE)} />
            </ScrollView>
          )}
          {cards.length === 0 && (
            <EmptyState art="search" title={t("No cards match")} text={n ? t("Try another search or remove a filter.") : t("Try a different name or card number.")} />
          )}
          <CardGrid
            layout="3"
            cards={cards.map((c) => ({
              key: c.id,
              cardId: c.id,
              name: c.name,
              image: cardImage(c.image),
              subtitle: `#${c.localId}`,
              owned: ownedSet.has(c.id),
              lang,
            }))}
          />
        </>
      )}

      <Sheet visible={sheet} title={t("Filter cards")} onClose={() => setSheet(false)} onReset={() => setDraft(NONE)} canReset={activeCount(draft) > 0} onApply={() => setFilters(draft)}>
        <SectionLabel>{t("Sort by")}</SectionLabel>
        <Segmented<Sort>
          value={draft.sort}
          onChange={(sort) => setDraft({ ...draft, sort })}
          options={[
            { value: "number", label: t("Number") },
            { value: "name", label: t("Name A–Z") },
          ]}
        />
        <SectionLabel>{t("Show")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={`${t("Saved only")} · ${counts.saved}`} active={draft.savedOnly} onPress={() => setDraft({ ...draft, savedOnly: !draft.savedOnly })} />
        </View>
        <SectionLabel>{t("Tags")}</SectionLabel>
        <TagChips value={draft.tags} onToggle={toggleDraftTag} counts={counts.tags} />
        <Text style={[styles.muted, { fontSize: 12 }]}>{t("A card matches if it has any of the selected tags.")}</Text>
      </Sheet>
    </ScrollView>
  );
}

/** Закладка в шапці: зберегти сет — він з'явиться в Сетах → «Збережені» і в Колекції → «Збережені». */
function SaveSetButton({ set, lang }: { set: SetDetail; lang: Lang }) {
  const { items } = useSavedSets();
  const saved = items.has(setKey(lang, set.id));
  return (
    <IconButton
      icon={saved ? "bookmark" : "bookmark-outline"}
      label={saved ? t("Remove set from saved") : t("Save set")}
      onPress={() =>
        toggleSavedSet({ setId: set.id, lang, name: set.name, logo: setLogo(set) ?? null }).then(
          (now) => toast(now ? t("Set saved. Find it in Sets → Saved.") : t("Set removed from saved.")),
          (e) => toast(e instanceof ApiError ? e.message : t("Couldn't save the set.")),
        )
      }
    />
  );
}
