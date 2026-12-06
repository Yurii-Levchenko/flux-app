// «Сети» для категорій з нашого бекенду (One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG; спорт — CardSight AI).
// Як у Pokémon: пошук, вкладки «Збережені / У процесі / Усі / Зібрані», панель фільтрів (сортування; для спорту — вид
// спорту), прогрес колекції й закладка на плитці. Стани: завантаження, порожньо, помилка джерела з повтором.
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { apiImage, listCatalogSets } from "./api";
import { FilterButton } from "./CardFilters";
import { catalogError, categoryLabel } from "./categories";
import { useCollection } from "./collection";
import { t, tc, tk, tn } from "./i18n";
import { setKey, useSavedSets } from "./savedSets";
import { SavedBadge } from "./sets";
import { Sheet } from "./Sheet";
import type { CatalogSet, Category } from "./types";
import { Button, Chip, EmptyState, ErrorBox, Loading, SearchField, SectionLabel, Segmented, colors, fonts, styles } from "./ui";

const PAGE = 40;
type Tab = "saved" | "progress" | "all" | "done";
type Sort = "newest" | "oldest" | "az" | "collected" | "size";
type Filters = { series: string[]; sort: Sort };
const DEFAULT: Filters = { series: [], sort: "newest" };
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: tk("Newest") },
  { value: "oldest", label: tk("Oldest") },
  { value: "az", label: tk("A–Z") },
  { value: "collected", label: tk("Most collected") },
  { value: "size", label: tk("Biggest") },
];
const activeCount = (f: Filters) => f.series.length + (f.sort !== "newest" ? 1 : 0);
const released = (s: CatalogSet) => s.release_date ?? s.year ?? "";

export function CatalogSets({ category, chips }: { category: Category; chips: ReactNode }) {
  const { data } = useCollection();
  const savedSets = useSavedSets().items;
  const [sets, setSets] = useState<CatalogSet[] | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [limit, setLimit] = useState(PAGE);
  const [filters, setFilters] = useState<Filters>(DEFAULT);
  const [draft, setDraft] = useState<Filters>(DEFAULT);
  const [sheet, setSheet] = useState(false);

  const load = () => {
    setSets(null);
    setError(null);
    listCatalogSets(category).then(
      (r) => setSets(r.sets),
      (e) => setError(catalogError(e, t("Couldn't load sets. Check your connection."))),
    );
  };
  useEffect(() => {
    setQuery("");
    setFilters(DEFAULT);
    setLimit(PAGE);
    load();
  }, [category]);

  // Скільки різних карток сету вже в колекції. ID карток цих джерел не містять ID сету, тож звіряємо назву сету
  // (у спорту в картці назва з роком: «2023 Panini Prizm»).
  const ownedByName = useMemo(() => {
    const m = new Map<string, Set<string>>();
    data?.items
      .filter((i) => i.category === category && i.set_name)
      .forEach((i) => m.set(i.set_name!, (m.get(i.set_name!) ?? new Set()).add(i.card_id)));
    return m;
  }, [data, category]);
  const owned = (s: CatalogSet) => (ownedByName.get(s.name)?.size ?? 0) + (s.year ? ownedByName.get(`${s.year} ${s.name}`)?.size ?? 0 : 0);
  const done = (s: CatalogSet) => !!s.card_count && owned(s) >= s.card_count;
  const isSaved = (s: CatalogSet) => savedSets.has(setKey("en", s.id, category));

  const series = useMemo(() => [...new Set((sets ?? []).map((s) => s.series).filter((s): s is string => !!s))], [sets]);
  const shown = useMemo(() => {
    let list = sets ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q) || (s.year ?? "").includes(q));
    if (tab === "saved") list = list.filter(isSaved);
    if (tab === "progress") list = list.filter((s) => owned(s) > 0 && !done(s));
    if (tab === "done") list = list.filter(done);
    if (filters.series.length) list = list.filter((s) => filters.series.includes(s.series ?? ""));
    const by: Record<Sort, (a: CatalogSet, b: CatalogSet) => number> = {
      newest: (a, b) => released(b).localeCompare(released(a)),
      oldest: (a, b) => released(a).localeCompare(released(b)),
      az: (a, b) => a.name.localeCompare(b.name),
      collected: (a, b) => owned(b) - owned(a),
      size: (a, b) => (b.card_count ?? 0) - (a.card_count ?? 0),
    };
    // Спершу сети з іконкою (Magic), потім ті, що показують лише код; усередині груп — обране сортування.
    return [...list].sort((a, b) => Number(!a.logo) - Number(!b.logo) || by[filters.sort](a, b));
  }, [sets, query, tab, filters, ownedByName, savedSets]);
  const nFilters = activeCount(filters);
  const hasSizes = (sets ?? []).some((s) => s.card_count);

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {chips}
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
            {filters.series.map((s) => (
              <Chip key={s} label={t(s)} active removable onPress={() => setFilters({ ...filters, series: filters.series.filter((x) => x !== s) })} />
            ))}
            {filters.sort !== "newest" && (
              <Chip label={t(SORTS.find((s) => s.value === filters.sort)?.label ?? "")} active removable onPress={() => setFilters({ ...filters, sort: "newest" })} />
            )}
            <Chip label={t("Clear all")} onPress={() => setFilters(DEFAULT)} />
          </ScrollView>
        )}
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "saved", label: tc("sets", "Saved") },
            { value: "progress", label: t("In progress") },
            { value: "all", label: t("All") },
            { value: "done", label: t("Done") },
          ]}
        />

        {error && <ErrorBox message={error.message} onRetry={error.retry ? load : undefined} />}
        {!sets && !error && <Loading label={t("Loading sets…")} />}
        {sets && shown.length === 0 && tab === "saved" && (
          <EmptyState art="set" title={t("No saved sets yet")} text={t("Open a set and tap the bookmark to keep it here.")}>
            <Button title={t("Browse all sets")} icon="grid-outline" variant="secondary" onPress={() => setTab("all")} />
          </EmptyState>
        )}
        {sets && shown.length === 0 && tab === "progress" && (
          <EmptyState art="set" title={t("No set started")} text={t("Add a card from any set and track how close you are to completing it.")}>
            <Button title={t("Browse all sets")} icon="grid-outline" variant="secondary" onPress={() => setTab("all")} />
          </EmptyState>
        )}
        {sets && shown.length === 0 && tab === "done" && (
          <EmptyState art="set" title={t("No set finished yet")} text={t("Complete every card of a set and it shows up here.")} />
        )}
        {sets && shown.length === 0 && tab === "all" && (
          <EmptyState
            art="search"
            title={sets.length ? t("No sets match") : t("No sets yet")}
            text={
              sets.length
                ? nFilters
                  ? t("Try removing a filter.")
                  : t("Try another name.")
                : t("The source has no sets for {category} right now.", { category: categoryLabel(category) })
            }
          >
            {nFilters > 0 && <Button title={t("Clear filters")} variant="secondary" onPress={() => setFilters(DEFAULT)} />}
          </EmptyState>
        )}
        {sets && shown.length > 0 && <Text style={styles.muted}>{tn(shown.length, "{n} set", "{n} sets")}</Text>}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
          {shown.slice(0, limit).map((s) => (
            <CatalogSetTile key={s.id} set={s} owned={owned(s)} saved={isSaved(s)} />
          ))}
        </View>
        {shown.length > limit && <Button title={t("Show more sets")} variant="secondary" onPress={() => setLimit((l) => l + PAGE)} />}
      </ScrollView>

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
          {SORTS.filter((s) => s.value !== "size" || hasSizes).map((s) => (
            <Chip key={s.value} label={t(s.label)} active={draft.sort === s.value} onPress={() => setDraft({ ...draft, sort: s.value })} />
          ))}
        </View>
        {series.length > 1 && (
          <>
            <SectionLabel>{category === "sports" ? t("Sport") : t("Series")}</SectionLabel>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {series.map((s) => (
                <Chip
                  key={s}
                  label={t(s)}
                  active={draft.series.includes(s)}
                  onPress={() => setDraft({ ...draft, series: draft.series.includes(s) ? draft.series.filter((x) => x !== s) : [...draft.series, s] })}
                />
              ))}
            </View>
          </>
        )}
      </Sheet>
    </>
  );
}

/** Як SetTile у Pokémon: обкладинка (логотип або фото першої картки), інакше — код сету великим текстом. */
function CatalogSetTile({ set, owned, saved }: { set: CatalogSet; owned: number; saved: boolean }) {
  const [failed, setFailed] = useState(false); // обкладинка не завантажилась — показуємо код
  const cover = failed ? null : apiImage(set.logo);
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/set/[id]", params: { id: set.id, category: set.category, name: set.name, ...(set.logo ? { logo: set.logo } : {}) } })
      }
      style={({ pressed }) => [styles.card, { width: "48.5%", alignItems: "center", gap: 8, paddingVertical: 14 }, pressed && { opacity: 0.85 }]}
    >
      {saved && <SavedBadge />}
      <View style={{ height: 52, width: "100%", alignItems: "center", justifyContent: "center" }}>
        {cover ? (
          // Іконки сетів Magic (Scryfall) — чорні SVG: фарбуємо в колір коду, щоб було видно на темному тлі.
          <Image
            source={{ uri: cover }}
            style={{ width: "88%", height: 52 }}
            contentFit="contain"
            transition={150}
            onError={() => setFailed(true)}
            tintColor={set.category === "magic" ? colors.steel : undefined}
          />
        ) : (
          // adjustsFontSizeToFit не працює у веб-версії: довгі коди спорту (TIM HORTONS) — меншим кеглем.
          <Text style={{ fontFamily: fonts.black, fontSize: set.code.length > 8 ? 16 : 22, color: colors.steel }} numberOfLines={1} adjustsFontSizeToFit>
            {set.code}
          </Text>
        )}
      </View>
      <Text style={[styles.h3, { textAlign: "center", fontSize: 14 }]} numberOfLines={2}>
        {set.name}
      </Text>
      {owned > 0 && set.card_count ? (
        <View style={{ width: "100%", gap: 4 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
            <View style={{ width: `${Math.min(1, owned / set.card_count) * 100}%`, height: "100%", backgroundColor: owned >= set.card_count ? colors.up : colors.gold }} />
          </View>
          <Text style={[styles.muted, { textAlign: "center", fontSize: 12 }]}>{t("{owned}/{total} collected", { owned, total: set.card_count })}</Text>
        </View>
      ) : (
        <Text style={[styles.muted, { fontSize: 12, textAlign: "center" }]} numberOfLines={1}>
          {/* Як у Pokémon: кількість карток; для спорту (кількості немає) — вид спорту (+ скільки вже зібрано). Рік не
              пишемо: у спорту він здебільшого той самий («· 2026») і лише засмічує плитку. */}
          {set.card_count
            ? tn(set.card_count, "{n} card", "{n} cards")
            : [set.series ? t(set.series) : null, owned > 0 ? tn(owned, "{n} owned", "{n} owned") : null].filter(Boolean).join(", ")}
        </Text>
      )}
    </Pressable>
  );
}
