// Collection: зверху категорія (Pokémon, One Piece, Magic, Yu-Gi-Oh!, Lorcana, спорт), далі All / Cards / Slabs (/ Sealed)
// і окремо кружечок-закладка Saved. All — уся колекція гри (картки й слаби), Slabs — грейдовані, Saved — вішліст і теги
// цієї гри. Головна («Усі ›») завжди відкриває All (src/collectionView.ts).
// Для All, Cards і Slabs: пошук (назва або сет) і фільтри в шторці — сортування, сети, теги, грейдингова компанія.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { FilterButton, TagChips } from "../../src/CardFilters";
import { SavedList } from "../../src/SavedList";
import { CardGrid, type Layout } from "../../src/cards";
import { savedTabLabel } from "../../src/catalog";
import { CategoryChips, categoryLabel } from "../../src/categories";
import { useCollection } from "../../src/collection";
import { takeShowAll } from "../../src/collectionView";
import { t, tk, tn } from "../../src/i18n";
import { tagLabel, useMarks } from "../../src/marks";
import { useMoney } from "../../src/currency";
import { portfolioTile } from "../../src/portfolioTiles";
import { Sheet } from "../../src/Sheet";
import { SHOW_SOON, comingSoon } from "../../src/toast";
import type { CardTag, Category, PortfolioItem } from "../../src/types";
import { Button, Card, Chip, EmptyState, ErrorBox, IconButton, LargeHeader, Loading, Pill, SearchField, SectionLabel, Segmented, colors, styles } from "../../src/ui";

type Kind = "all" | "cards" | "slabs" | "saved" | "sealed";
type Sort = "recent" | "value_desc" | "value_asc" | "name";
type Filters = { sort: Sort; sets: string[]; tags: CardTag[]; graders: string[] };
const NONE: Filters = { sort: "recent", sets: [], tags: [], graders: [] };
const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: tk("Recently added") },
  { value: "value_desc", label: tk("Value: high to low") },
  { value: "value_asc", label: tk("Value: low to high") },
  { value: "name", label: tk("Name A–Z") },
];
const activeCount = (f: Filters) => (f.sort !== "recent" ? 1 : 0) + f.sets.length + f.tags.length + f.graders.length;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function sortItems(items: PortfolioItem[], sort: Sort): PortfolioItem[] {
  const list = [...items];
  switch (sort) {
    case "value_desc":
      return list.sort((a, b) => (b.total_value ?? -1) - (a.total_value ?? -1));
    case "value_asc":
      // без ціни — в кінці
      return list.sort((a, b) => (a.total_value ?? Number.MAX_VALUE) - (b.total_value ?? Number.MAX_VALUE));
    case "name":
      return list.sort((a, b) => a.name.localeCompare(b.name));
    default:
      return list.sort((a, b) => b.added_at.localeCompare(a.added_at));
  }
}

export default function Collection() {
  const fmt = useMoney();
  const { data, error, loading, refresh } = useCollection();
  const marks = useMarks().items;
  const [category, setCategory] = useState<Category>("pokemon");
  const [kind, setKind] = useState<Kind>("all");
  const [layout, setLayout] = useState<Layout>("3");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NONE);
  const [draft, setDraft] = useState<Filters>(NONE);
  const [sheet, setSheet] = useState(false);

  // Позиції без category — зі старих версій бекенду, це Pokémon.
  const inCategory = data?.items.filter((i) => (i.category ?? "pokemon") === category) ?? [];
  const raw = inCategory.filter((i) => i.condition === "raw");
  const slabs = inCategory.filter((i) => i.condition === "graded");
  const all = kind === "all" ? inCategory : kind === "cards" ? raw : slabs;
  const owned = kind === "all" || kind === "cards" || kind === "slabs"; // екрани з картками портфеля
  const noCards = (kind === "all" && inCategory.length === 0) || (kind === "cards" && raw.length === 0);

  // Варіанти для шторки — лише те, що справді є в цій частині колекції.
  const options = useMemo(() => {
    const sets = new Map<string, number>();
    const graders = new Map<string, number>();
    const tags = new Map<CardTag, number>();
    for (const i of all) {
      if (i.set_name) sets.set(i.set_name, (sets.get(i.set_name) ?? 0) + 1);
      if (i.grade_company) graders.set(i.grade_company, (graders.get(i.grade_company) ?? 0) + 1);
      marks.get(i.card_id)?.tags.forEach((tag) => tags.set(tag, (tags.get(tag) ?? 0) + 1));
    }
    return { sets: [...sets].sort((a, b) => a[0].localeCompare(b[0])), graders: [...graders].sort(), tags };
  }, [all, marks]);

  const shown = useMemo(() => {
    let list = all;
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((i) => i.name.toLowerCase().includes(q) || (i.set_name ?? "").toLowerCase().includes(q));
    if (filters.sets.length) list = list.filter((i) => i.set_name && filters.sets.includes(i.set_name));
    if (filters.graders.length && kind !== "cards") list = list.filter((i) => i.grade_company && filters.graders.includes(i.grade_company));
    if (filters.tags.length) list = list.filter((i) => marks.get(i.card_id)?.tags.some((tag) => filters.tags.includes(tag)));
    return sortItems(list, filters.sort);
  }, [all, query, filters, marks, kind]);

  const qty = shown.reduce((n, i) => n + i.quantity, 0);
  const n = activeCount(filters);
  const narrowed = n > 0 || query.trim().length > 0;
  const unpriced = all.filter((i) => i.unit_value === null).length;

  function switchCategory(c: Category) {
    setCategory(c);
    setQuery("");
    setFilters(NONE); // сети й компанії в різних категоріях різні
  }

  function switchKind(k: Kind) {
    setKind(k);
    setQuery("");
    setFilters(NONE); // у карток і слабів різні сети/компанії — фільтри не переносимо
  }

  useFocusEffect(
    useCallback(() => {
      if (takeShowAll()) switchKind("all");
    }, []),
  );

  return (
    <View style={styles.screen}>
      <LargeHeader
        title={t("Collection")}
        right={
          <>
            {(data?.cards_count ?? 0) > 0 && (
              <IconButton icon="share-outline" label={t("Share collection")} onPress={() => router.push("/share-collection")} />
            )}
            <IconButton icon="time-outline" label={t("Recently viewed")} onPress={() => router.push("/history")} />
            <IconButton icon="add" label={t("Add a card")} onPress={() => router.push("/search")} />
          </>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={refresh} tintColor={colors.navy} />}
      >
        <CategoryChips value={category} onChange={switchCategory} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Segmented<Kind>
            value={kind}
            onChange={switchKind}
            style={{ flex: 1 }}
            options={[
              { value: "all", label: t("All") },
              { value: "cards", label: t("Cards") },
              { value: "slabs", label: t("Slabs") },
              ...(SHOW_SOON ? [{ value: "sealed" as Kind, label: t("Sealed") }] : []),
            ]}
          />
          {/* Saved — окремо: це не частина колекції, а вішліст і теги. Активна — заповнена закладка на синьому. */}
          <IconButton
            icon={kind === "saved" ? "bookmark" : "bookmark-outline"}
            label={savedTabLabel()}
            dark={kind === "saved"}
            onPress={() => switchKind(kind === "saved" ? "all" : "saved")}
          />
        </View>

        {owned && all.length > 0 && (
          <>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t("Search by card or set")}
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
                {filters.sort !== "recent" && (
                  <Chip label={t(SORTS.find((s) => s.value === filters.sort)!.label)} active removable onPress={() => setFilters({ ...filters, sort: "recent" })} />
                )}
                {filters.sets.map((s) => (
                  <Chip key={s} label={s} active removable onPress={() => setFilters({ ...filters, sets: toggle(filters.sets, s) })} />
                ))}
                {filters.graders.map((g) => (
                  <Chip key={g} label={g} active removable onPress={() => setFilters({ ...filters, graders: toggle(filters.graders, g) })} />
                ))}
                {filters.tags.map((tag) => (
                  <Chip key={tag} label={tagLabel(tag)} active removable onPress={() => setFilters({ ...filters, tags: toggle(filters.tags, tag) })} />
                ))}
                <Chip label={t("Clear all")} onPress={() => setFilters(NONE)} />
              </ScrollView>
            )}
          </>
        )}

        {kind !== "saved" && kind !== "sealed" && (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            {SHOW_SOON && <Chip label={t("All")} active onPress={() => undefined} />}
            {SHOW_SOON && <Chip label={t("＋ Binder")} onPress={() => comingSoon(t("Binders"))} />}
            <View style={{ flex: 1 }} />
            {owned && all.length > 0 && (
              <Segmented<Layout>
                value={layout}
                onChange={setLayout}
                style={{ width: 150 }}
                options={[
                  { value: "2", label: "", icon: "grid-outline" },
                  { value: "3", label: "", icon: "apps-outline" },
                  { value: "list", label: "", icon: "list-outline" },
                ]}
              />
            )}
          </View>
        )}

        {kind === "saved" && <SavedList category={category} />}

        {error && kind !== "saved" && <ErrorBox message={error} onRetry={refresh} />}
        {!data && loading && <Loading label={t("Loading your collection…")} />}

        {data && owned && all.length > 0 && (
          <>
            <Card style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View>
                <Text style={styles.muted}>{narrowed ? t("Value of shown cards") : kind === "all" ? t("Collection value") : kind === "cards" ? t("Cards value") : t("Slabs value")}</Text>
                <Text style={styles.big}>{fmt(shown.reduce((sum, i) => sum + (i.total_value ?? 0), 0), data.currency)}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Pill label={tn(qty, "{n} card", "{n} cards")} />
                {!narrowed && unpriced > 0 && <Text style={[styles.muted, { fontSize: 11 }]}>{t("{n} without price", { n: unpriced })}</Text>}
              </View>
            </Card>
            {shown.length === 0 ? (
              <EmptyState art="search" title={t("No cards match")} text={t("Try another search or remove a filter.")}>
                <Button
                  title={t("Clear search and filters")}
                  variant="secondary"
                  onPress={() => {
                    setQuery("");
                    setFilters(NONE);
                  }}
                />
              </EmptyState>
            ) : (
              <CardGrid layout={layout} cards={shown.map(portfolioTile)} />
            )}
          </>
        )}

        {data && noCards && category !== "pokemon" && (
          <EmptyState
            art="cards"
            title={t("No {category} cards yet", { category: categoryLabel(category) })}
            text={t("Open a set in Sets, pick a card and add it — it lands here with its price.")}
          >
            <Button title={t("Browse sets")} icon="grid-outline" variant="gold" onPress={() => router.push("/sets")} />
          </EmptyState>
        )}
        {data && noCards && category === "pokemon" && (
          <EmptyState art="cards" title={t("No cards yet")} text={t("Scan a card or find it in search — it lands here with its price.")}>
            <Button title={t("Scan cards")} icon="scan" variant="gold" onPress={() => router.push("/scan")} />
            <Button title={t("Search & add")} icon="search" variant="secondary" onPress={() => router.push("/search")} />
          </EmptyState>
        )}
        {data && kind === "slabs" && slabs.length === 0 && (
          <EmptyState art="slab" title={t("No slabs yet")} text={t("Graded a card? Open it and choose “Add as slab” with its grade.")}>
            <Button title={t("Add a slab")} icon="ribbon-outline" variant="primary" onPress={() => router.push("/search")} />
          </EmptyState>
        )}
        {kind === "sealed" && (
          <EmptyState art="sealed" title={t("No sealed yet")} text={t("Booster boxes, ETBs and blisters — track sealed products next to your cards.")}>
            <Button title={t("Add sealed")} icon="cube-outline" onPress={() => comingSoon(t("Sealed products"))} />
          </EmptyState>
        )}
      </ScrollView>

      <Sheet visible={sheet} title={t("Filter cards")} onClose={() => setSheet(false)} onReset={() => setDraft(NONE)} canReset={activeCount(draft) > 0} onApply={() => setFilters(draft)}>
        <SectionLabel>{t("Sort by")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {SORTS.map((s) => (
            <Chip key={s.value} label={t(s.label)} active={draft.sort === s.value} onPress={() => setDraft({ ...draft, sort: s.value })} />
          ))}
        </View>
        {kind !== "cards" && options.graders.length > 0 && (
          <>
            <SectionLabel>{t("Grading company")}</SectionLabel>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {options.graders.map(([g, count]) => (
                <Chip key={g} label={g} count={count} active={draft.graders.includes(g)} onPress={() => setDraft({ ...draft, graders: toggle(draft.graders, g) })} />
              ))}
            </View>
          </>
        )}
        <SectionLabel>{t("Tags")}</SectionLabel>
        <TagChips value={draft.tags} onToggle={(tag) => setDraft({ ...draft, tags: toggle(draft.tags, tag) })} counts={options.tags} />
        {options.sets.length > 0 && (
          <>
            <SectionLabel>{t("Set")}</SectionLabel>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {options.sets.map(([s, count]) => (
                <Chip key={s} label={s} count={count} active={draft.sets.includes(s)} onPress={() => setDraft({ ...draft, sets: toggle(draft.sets, s) })} />
              ))}
            </View>
          </>
        )}
      </Sheet>
    </View>
  );
}
