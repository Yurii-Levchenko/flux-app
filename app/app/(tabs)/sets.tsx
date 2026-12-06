// Sets: ряд категорій (Pokémon, One Piece, Magic, Yu-Gi-Oh!, Lorcana, спорт). Pokémon — усі сети TCGdex (англійські або
// японські), прогрес збору, фільтри за серією, сортування, приховування промо. Пошук — спершу сети, нижче картки
// з такою назвою (з назвою свого сету): можна ввести «Charizard» і перейти до потрібного сету чи картки. Інші категорії — з нашого бекенду (CatalogSets).
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { CardGrid, type TileCard } from "../../src/cards";
import { CatalogSets } from "../../src/CatalogSets";
import { CategoryChips } from "../../src/categories";
import {
  cardImage,
  cardLangLabel,
  isSpecialSet,
  listSets,
  searchCards,
  seriesIndex,
  setIdOf,
  setLogo,
  type CardBrief,
  type Lang,
  type Serie,
  type SetBrief,
} from "../../src/catalog";
import { useSameArt } from "../../src/sameArt";
import { useCollection } from "../../src/collection";
import { lang as uiLang, t, tc, tk, tn } from "../../src/i18n";
import { SetTile } from "../../src/sets";
import { FilterButton } from "../../src/CardFilters";
import { Sheet } from "../../src/Sheet";
import { getPrefs } from "../../src/prefs";
import { setKey, useSavedSets } from "../../src/savedSets";
import type { Category } from "../../src/types";
import { Button, Chip, EmptyState, ErrorBox, LargeHeader, Loading, SearchField, SectionLabel, Segmented, colors, fonts, styles } from "../../src/ui";

type Tab = "saved" | "progress" | "all" | "done";
type Sort = "newest" | "oldest" | "az" | "collected" | "size";
type Filters = { series: string[]; sort: Sort; hideSpecial: boolean };
const PAGE = 40;
// Картки в пошуку сетів: скільки показуємо одразу і з якої довжини запиту шукаємо.
const CARD_HITS = 12;
const MIN_CARD_QUERY = 2;
const DEFAULT: Filters = { series: [], sort: "newest", hideSpecial: false };
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: tk("Newest") },
  { value: "oldest", label: tk("Oldest") },
  { value: "az", label: tk("A–Z") },
  { value: "collected", label: tk("Most collected") },
  { value: "size", label: tk("Biggest") },
];
const activeCount = (f: Filters) => f.series.length + (f.sort !== "newest" ? 1 : 0) + (f.hideSpecial ? 1 : 0);

export default function Sets() {
  const { data } = useCollection();
  const [category, setCategory] = useState<Category>(() => getPrefs().collects[0] ?? "pokemon"); // з онбордингу «What do you collect?»
  const [lang, setLang] = useState<Lang>("en");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [sets, setSets] = useState<SetBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [filters, setFilters] = useState<Filters>(DEFAULT);
  const [draft, setDraft] = useState<Filters>(DEFAULT);
  const [sheet, setSheet] = useState(false);
  const [series, setSeries] = useState<{ series: Serie[]; setSerie: Map<string, string> } | null>(null);
  const [cardHits, setCardHits] = useState<CardBrief[] | null>(null);
  const [cardLimit, setCardLimit] = useState(CARD_HITS);

  // Картки з такою назвою — другим блоком під сетами; запит — коли людина перестала друкувати.
  const cardQuery = query.trim();
  useEffect(() => {
    setCardLimit(CARD_HITS);
    if (category !== "pokemon" || cardQuery.length < MIN_CARD_QUERY) {
      setCardHits(null);
      return;
    }
    let live = true;
    setCardHits(null);
    const timer = setTimeout(() => {
      searchCards({ lang, name: cardQuery, perPage: 200 }).then(
        (c) => live && setCardHits(c),
        () => live && setCardHits([]),
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [cardQuery, lang, category]);

  useEffect(() => {
    setSeries(null);
    setFilters(DEFAULT);
    seriesIndex(lang).then(setSeries, () => setSeries({ series: [], setSerie: new Map() }));
  }, [lang]);

  const load = () => {
    setSets(null);
    setError(null);
    listSets(lang).then(setSets, () => setError(t("Couldn't load sets. Check your connection.")));
  };
  useEffect(load, [lang]);

  // Скільки карток кожного сету вже є в колекції (ID картки = ID сету + номер).
  const savedSets = useSavedSets().items;
  const owned = useMemo(() => {
    const m = new Map<string, number>();
    if (lang !== "en") return m;
    new Set(data?.items.filter((i) => (i.category ?? "pokemon") === "pokemon").map((i) => i.card_id)).forEach((id) => m.set(setIdOf(id), (m.get(setIdOf(id)) ?? 0) + 1));
    return m;
  }, [data, lang]);

  const filtered = useMemo(() => {
    let list = sets ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
    const done = (s: SetBrief) => (owned.get(s.id) ?? 0) >= (s.cardCount.official || s.cardCount.total);
    if (tab === "saved") list = list.filter((s) => savedSets.has(setKey(lang, s.id)));
    if (tab === "progress") list = list.filter((s) => (owned.get(s.id) ?? 0) > 0 && !done(s));
    if (tab === "done") list = list.filter(done);
    if (filters.series.length && series) list = list.filter((s) => filters.series.includes(series.setSerie.get(s.id) ?? ""));
    if (filters.hideSpecial) list = list.filter((s) => !isSpecialSet(s));
    const by: Record<Sort, ((a: SetBrief, b: SetBrief) => number) | null> = {
      newest: null,
      oldest: null,
      az: (a, b) => a.name.localeCompare(b.name),
      collected: (a, b) => (owned.get(b.id) ?? 0) - (owned.get(a.id) ?? 0),
      size: (a, b) => b.cardCount.total - a.cardCount.total,
    };
    if (filters.sort === "oldest") list = [...list].reverse();
    const cmp = by[filters.sort];
    if (cmp) list = [...list].sort(cmp);
    // Спершу сети з лого, потім ті, що показують лише код; порядок усередині груп — як обрано вище (sort стабільний).
    return [...list].sort((a, b) => Number(!setLogo(a)) - Number(!setLogo(b)));
  }, [sets, query, tab, owned, filters, series, savedSets, lang]);
  const nFilters = activeCount(filters);
  const searching = tab === "all" && cardQuery.length >= MIN_CARD_QUERY;
  const setNames = useMemo(() => new Map((sets ?? []).map((s) => [s.id, s.name])), [sets]);
  const ownedCards = useMemo(() => new Set(lang === "en" ? data?.items.map((i) => i.card_id) : []), [data, lang]);
  const noImage = useMemo(() => (cardHits ?? []).slice(0, cardLimit).filter((c) => !c.image).map((c) => c.id), [cardHits, cardLimit]);
  const art = useSameArt(noImage, lang, noImage.length > 0, false);
  const cardTiles: TileCard[] = (cardHits ?? []).slice(0, cardLimit).map((c) => ({
    key: c.id,
    cardId: c.id,
    name: c.name,
    image: cardImage(c.image) ?? art.images.get(c.id),
    subtitle: `${setNames.get(setIdOf(c.id)) ?? setIdOf(c.id).toUpperCase()} #${c.localId}`,
    number: `#${c.localId}`,
    owned: ownedCards.has(c.id),
    lang,
  }));
  const serieName = (id: string) => series?.series.find((s) => s.id === id)?.name ?? id;

  return (
    <View style={styles.screen}>
      <LargeHeader
        title={t("Sets")}
        right={
          category === "pokemon" && (
          <Segmented<Lang>
            value={lang}
            onChange={setLang}
            style={{ width: uiLang === "uk" ? 220 : 170 }}
            options={[
              { value: "en", label: cardLangLabel("en") },
              { value: "ja", label: cardLangLabel("ja") },
            ]}
          />
          )
        }
      />
      {category !== "pokemon" ? (
        <CatalogSets category={category} chips={<CategoryChips value={category} onChange={setCategory} />} />
      ) : (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <CategoryChips value={category} onChange={setCategory} />
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t("Search sets")}
          right={
            <FilterButton
              count={nFilters}
              onPress={() => {
                setDraft(filters);
                setSheet(true);
              }}
            />
          }
        />
        {nFilters > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {filters.series.map((id) => (
              <Chip key={id} label={serieName(id)} active removable onPress={() => setFilters({ ...filters, series: filters.series.filter((s) => s !== id) })} />
            ))}
            {filters.sort !== "newest" && (
              <Chip label={t(SORTS.find((s) => s.value === filters.sort)?.label ?? "")} active removable onPress={() => setFilters({ ...filters, sort: "newest" })} />
            )}
            {filters.hideSpecial && <Chip label={t("Main sets only")} active removable onPress={() => setFilters({ ...filters, hideSpecial: false })} />}
            <Chip label={t("Clear all")} onPress={() => setFilters(DEFAULT)} />
          </ScrollView>
        )}
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            // «All» — вкладка за замовчуванням, тож вона перша.
            { value: "all", label: t("All") },
            { value: "progress", label: t("In progress") },
            { value: "saved", label: tc("sets", "Saved") },
            { value: "done", label: t("Done") },
          ]}
        />
        {error && <ErrorBox message={error} onRetry={load} />}
        {!sets && !error && <Loading label={t("Loading sets…")} />}

        {sets && filtered.length === 0 && tab === "progress" && (
          <EmptyState art="set" title={t("No set started")} text={t("Add a card from any set and track how close you are to completing it.")}>
            <Button title={t("Browse all sets")} icon="grid-outline" onPress={() => setTab("all")} />
          </EmptyState>
        )}
        {sets && filtered.length === 0 && tab === "saved" && (
          <EmptyState art="set" title={t("No saved sets yet")} text={t("Open a set and tap the bookmark to keep it here.")}>
            <Button title={t("Browse all sets")} icon="grid-outline" variant="secondary" onPress={() => setTab("all")} />
          </EmptyState>
        )}
        {sets && filtered.length === 0 && tab === "done" && (
          <EmptyState art="set" title={t("No set finished yet")} text={t("Complete every card of a set and it shows up here.")} />
        )}
        {sets && filtered.length === 0 && tab === "all" && !(searching && cardHits?.length !== 0) && (
          <EmptyState art="search" title={t("No sets match")} text={nFilters ? t("Try removing a filter.") : t("Try another name.")}>
            {nFilters > 0 && <Button title={t("Clear filters")} variant="secondary" onPress={() => setFilters(DEFAULT)} />}
          </EmptyState>
        )}
        {sets && filtered.length > 0 && (
          <Text style={styles.muted}>
            {tn(filtered.length, "{n} set", "{n} sets")}
          </Text>
        )}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
          {filtered.slice(0, limit).map((s) => (
            <SetTile key={s.id} set={s} owned={owned.get(s.id) ?? 0} lang={lang} />
          ))}
        </View>
        {filtered.length > limit && <Button title={t("Show more sets")} variant="secondary" onPress={() => setLimit((l) => l + PAGE)} />}

        {searching && sets && (
          <>
            <SectionLabel>{t("Cards")}</SectionLabel>
            {!cardHits ? (
              <Loading label={t("Searching…")} />
            ) : cardHits.length === 0 ? (
              <Text style={styles.muted}>{t("No cards with this name.")}</Text>
            ) : (
              <>
                <CardGrid cards={cardTiles} layout="list" />
                {cardHits.length > cardLimit && (
                  <Button title={t("Show more cards")} variant="secondary" onPress={() => setCardLimit((l) => l + CARD_HITS * 2)} />
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
      )}

      <Sheet
        visible={sheet}
        title={t("Filter sets")}
        onClose={() => setSheet(false)}
        onReset={() => setDraft(DEFAULT)}
        canReset={activeCount(draft) > 0}
        onApply={() => {
          setFilters(draft);
          setLimit(PAGE);
        }}
      >
        <SectionLabel>{t("Sort by")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {SORTS.filter((s) => s.value !== "collected" || lang === "en").map((s) => (
            <Chip key={s.value} label={t(s.label)} active={draft.sort === s.value} onPress={() => setDraft({ ...draft, sort: s.value })} />
          ))}
        </View>
        <SectionLabel>{t("Series")}</SectionLabel>
        {!series ? (
          <Loading />
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {series.series.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                active={draft.series.includes(s.id)}
                onPress={() =>
                  setDraft({ ...draft, series: draft.series.includes(s.id) ? draft.series.filter((x) => x !== s.id) : [...draft.series, s.id] })
                }
              />
            ))}
          </View>
        )}
        <SectionLabel>{t("Show")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={t("All sets")} active={!draft.hideSpecial} onPress={() => setDraft({ ...draft, hideSpecial: false })} />
          <Chip label={t("Main sets only")} active={draft.hideSpecial} onPress={() => setDraft({ ...draft, hideSpecial: true })} />
        </View>
        <Text style={[styles.muted, { fontSize: 12 }]}>{t("Main sets hide promos, starter decks, trainer kits and energies.")}</Text>
      </Sheet>
    </View>
  );
}
