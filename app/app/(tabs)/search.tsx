// Search: популярні картки з цінами, пошук англійських і японських карток та сетів, фільтри.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getPrice } from "../../src/api";
import { CardGrid, type Layout, type TileCard } from "../../src/cards";
import { RARITIES, cardImage, cardLangLabel, listSets, sortByNameLabel, searchCards, setIdOf, type CardBrief, type Lang, type SetBrief, type SortField } from "../../src/catalog";
import { ownedIds, useCollection } from "../../src/collection";
import { t, tk } from "../../src/i18n";
import { portfolioTile } from "../../src/portfolioTiles";
import { SetTile } from "../../src/sets";
import { comingSoon } from "../../src/toast";
import type { PriceResponse } from "../../src/types";
import { Button, Chip, EmptyState, ErrorBox, IconButton, LargeHeader, Loading, SearchField, Segmented, colors, fonts, money, styles } from "../../src/ui";

type Tab = "top" | "en" | "ja" | "sets" | "sealed";

// Відомі дорогі картки для вкладки Top. Ціни — живі, з нашого бекенду (TCGplayer).
const POPULAR = ["swsh7-215", "sv08.5-161", "base1-4", "sv03.5-199", "neo2-10", "sv08-238"];

type Filters = { sort: SortField; layout: Layout; rarity: string | null };
const DEFAULT_FILTERS: Filters = { sort: "relevance", layout: "3", rarity: null };

// Підписи мов карток (en / ja) беремо з cardLangLabel(); решту перекладаємо через t() там, де показуємо.
const TABS: [Tab, string][] = [
  ["top", tk("Top")],
  ["en", "English"],
  ["ja", "Japanese"],
  ["sets", tk("Sets")],
  ["sealed", tk("Sealed")],
];

export default function Search() {
  const { data } = useCollection();
  const owned = useMemo(() => ownedIds(data), [data]);
  const [tab, setTab] = useState<Tab>("top");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [mine, setMine] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const lang: Lang = tab === "ja" ? "ja" : "en";
  const cardTab = tab === "en" || tab === "ja" || (tab === "top" && debounced.length > 0);
  const placeholder = t("Try {example}", { example: tab === "sets" ? "Evolving Skies" : tab === "ja" ? "ピカチュウ" : "Charizard" });

  let body;
  if (mine && !debounced && tab !== "sets" && tab !== "sealed") body = <MineList />;
  else if (tab === "top" && !debounced) body = <Popular owned={owned} />;
  else if (cardTab) body = <CardResults query={debounced} lang={lang} filters={filters} owned={owned} mine={mine} />;
  else if (tab === "sets") body = <SetResults query={debounced} />;
  else
    body = (
      <EmptyState art="sealed" title={t("Sealed search is on its way")} text={t("Booster boxes, ETBs and blisters with live prices.")}>
        <Button title={t("Notify me")} icon="notifications-outline" variant="secondary" onPress={() => comingSoon(t("Sealed products"))} />
      </EmptyState>
    );

  return (
    <View style={styles.screen}>
      <LargeHeader
        title={t("Search")}
        left={<IconButton icon="chevron-back" label={t("Back")} onPress={() => (router.canGoBack() ? router.back() : router.navigate("/"))} />}
        right={
          <>
            <Pressable
              onPress={() => setMine((m) => !m)}
              accessibilityRole="switch"
              accessibilityState={{ checked: mine }}
              style={[
                styles.chip,
                { flexDirection: "row", gap: 6, alignItems: "center", paddingVertical: 9 },
                mine && { backgroundColor: colors.hero, borderColor: colors.hero },
              ]}
            >
              <Ionicons name={mine ? "checkmark-circle" : "ellipse-outline"} size={16} color={mine ? colors.gold : colors.muted} />
              <Text style={[styles.chipText, mine && { color: "#FFFFFF" }]}>{t("Mine")}</Text>
            </Pressable>
            <IconButton
              icon="options-outline"
              label={t("Filters and sort")}
              onPress={() => setShowFilters(true)}
              badge={filters.rarity !== null || filters.sort !== "relevance"}
            />
          </>
        }
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
          right={
            <Pressable onPress={() => router.push("/scan")} hitSlop={8} accessibilityLabel={t("Scan a card")}>
              <Ionicons name="scan" size={20} color={colors.navy} />
            </Pressable>
          }
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {TABS.map(([v, label]) => (
            <Chip key={v} label={v === "en" || v === "ja" ? cardLangLabel(v) : t(label)} active={tab === v} onPress={() => setTab(v)} />
          ))}
        </ScrollView>
        {body}
      </ScrollView>
      <FiltersSheet visible={showFilters} value={filters} onClose={() => setShowFilters(false)} onApply={setFilters} />
    </View>
  );
}

function MineList() {
  const { data } = useCollection();
  const items = data?.items ?? [];
  if (!items.length) {
    return (
      <EmptyState art="search" title={t("No cards of yours yet")} text={t("Turn off Mine to see every card.")}>
        <Button title={t("Scan it")} icon="scan" variant="gold" onPress={() => router.push("/scan")} />
      </EmptyState>
    );
  }
  return <CardGrid cards={items.map(portfolioTile)} />;
}

function Popular({ owned }: { owned: Set<string> }) {
  const [prices, setPrices] = useState<Record<string, PriceResponse>>({});
  useEffect(() => {
    POPULAR.forEach((id) =>
      getPrice(id)
        .then((p) => setPrices((s) => ({ ...s, [id]: p })))
        .catch(() => undefined),
    );
  }, []);
  const ready = POPULAR.filter((id) => prices[id]);
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={styles.h2}>{t("Popular picks")}</Text>
        <Text style={[styles.muted, { fontSize: 11, letterSpacing: 1 }]}>{t("TCGPLAYER · MARKET")}</Text>
      </View>
      {ready.length === 0 ? (
        <Loading label={t("Fetching live prices…")} />
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, rowGap: 14, marginTop: 6 }}>
          {ready.map((id, i) => {
            const p = prices[id];
            const usd = p.raw.find((r) => r.currency === "USD" && r.market !== null);
            return (
              <Pressable
                key={id}
                onPress={() => router.push({ pathname: "/card/[id]", params: { id } })}
                style={{ width: "31.6%", alignItems: "center" }}
              >
                <View style={{ width: "100%", aspectRatio: 1 / 1.395 }}>
                  {p.image && (
                    <Image
                      source={{ uri: p.image.replace(/high\.webp$/, "low.webp") }}
                      style={{ width: "100%", height: "100%", borderRadius: 8 }}
                      contentFit="cover"
                    />
                  )}
                  <View style={rankBadge}>
                    <Text style={{ color: colors.gold, fontFamily: fonts.black, fontSize: 11 }}>{i + 1}</Text>
                  </View>
                  {owned.has(id) && (
                    <View style={ownedBadge}>
                      <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                    </View>
                  )}
                </View>
                <Text style={{ fontFamily: fonts.black, fontSize: 15, color: colors.text, marginTop: 6 }}>{money(usd?.market)}</Text>
                <Text style={[styles.muted, { fontSize: 11 }]} numberOfLines={1}>
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const rankBadge = {
  position: "absolute" as const,
  top: -6,
  left: -6,
  width: 22,
  height: 22,
  borderRadius: 11,
  backgroundColor: colors.hero,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};
const ownedBadge = {
  position: "absolute" as const,
  top: 6,
  right: 6,
  backgroundColor: colors.up,
  borderRadius: 10,
  width: 20,
  height: 20,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};

const PER_PAGE = 30;

function CardResults({ query, lang, filters, owned, mine }: { query: string; lang: Lang; filters: Filters; owned: Set<string>; mine: boolean }) {
  const [cards, setCards] = useState<CardBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(true);
  const hasInput = !!query || !!filters.rarity;

  useEffect(() => {
    setError(null);
    setPage(1);
    if (!hasInput) {
      setCards([]);
      return;
    }
    setCards(null);
    searchCards({ lang, name: query || undefined, rarity: filters.rarity ?? undefined, sort: filters.sort, page: 1, perPage: PER_PAGE }).then(
      (c) => {
        setCards(c);
        setMore(c.length >= PER_PAGE * 0.6);
      },
      () => setError(t("Search is unavailable right now. Try again in a moment.")),
    );
  }, [query, lang, filters, hasInput]);

  async function loadMore() {
    const next = page + 1;
    const c = await searchCards({
      lang,
      name: query || undefined,
      rarity: filters.rarity ?? undefined,
      sort: filters.sort,
      page: next,
      perPage: PER_PAGE,
    }).catch(() => []);
    setCards((prev) => [...(prev ?? []), ...c]);
    setPage(next);
    setMore(c.length >= PER_PAGE * 0.6);
  }

  if (error) return <ErrorBox message={error} />;
  if (!cards) return <Loading label={t("Searching…")} />;
  if (!hasInput) {
    return <EmptyState art="search" title={lang === "ja" ? t("Search Japanese cards") : t("Search any card")} text={t("Type a Pokémon or card name.")} />;
  }
  const shown = mine ? cards.filter((c) => owned.has(c.id)) : cards;
  if (!shown.length) {
    return (
      <EmptyState art="search" title={mine ? t("No cards of yours match") : t("Nothing matches")} text={t("Check the spelling or try a shorter name.")}>
        <Button title={t("Scan it instead")} icon="scan" variant="secondary" onPress={() => router.push("/scan")} />
      </EmptyState>
    );
  }
  const tiles: TileCard[] = shown.map((c) => ({
    key: c.id,
    cardId: c.id,
    name: c.name,
    image: cardImage(c.image),
    subtitle: `${setIdOf(c.id).toUpperCase()} · #${c.localId}`,
    owned: owned.has(c.id),
    lang,
  }));
  return (
    <>
      <CardGrid cards={tiles} layout={filters.layout} />
      {more && !mine && <Button title={t("Load more")} variant="secondary" onPress={loadMore} />}
    </>
  );
}

function SetResults({ query }: { query: string }) {
  const { data } = useCollection();
  const [sets, setSets] = useState<SetBrief[] | null>(null);
  useEffect(() => {
    listSets("en").then(setSets, () => setSets([]));
  }, []);
  if (!sets) return <Loading />;
  const q = query.toLowerCase();
  const list = sets.filter((s) => !q || s.name.toLowerCase().includes(q)).slice(0, 30);
  const counts = new Map<string, number>();
  new Set(data?.items.map((i) => i.card_id)).forEach((id) => counts.set(setIdOf(id), (counts.get(setIdOf(id)) ?? 0) + 1));
  if (!list.length) return <EmptyState art="search" title={t("No sets match")} />;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
      {list.map((s) => (
        <SetTile key={s.id} set={s} owned={counts.get(s.id) ?? 0} lang="en" />
      ))}
    </View>
  );
}

function FiltersSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: Filters;
  onClose: () => void;
  onApply: (f: Filters) => void;
}) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);
  const changed = JSON.stringify(draft) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" }}>
        <View
          style={{
            backgroundColor: colors.bg,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            maxHeight: "88%",
            paddingBottom: insets.bottom + 12,
            width: "100%",
            maxWidth: 640,
            alignSelf: "center",
          }}
        >
          <View style={{ alignItems: "center", paddingTop: 8 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 }}>
            <Button title={t("Cancel")} variant="secondary" small onPress={onClose} />
            <Text style={styles.h3}>{t("Filters & Sort")}</Text>
            <Text
              onPress={() => changed && setDraft(DEFAULT_FILTERS)}
              style={{ fontFamily: fonts.extrabold, color: changed ? colors.goldDark : colors.faint, fontSize: 15, width: 70, textAlign: "right" }}
            >
              {t("Reset")}
            </Text>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 12 }}>
            <View style={[styles.card, { gap: 10 }]}>
              <Text style={styles.muted}>{t("Sort by")}</Text>
              <Segmented<SortField>
                value={draft.sort}
                onChange={(sort) => setDraft({ ...draft, sort })}
                options={[
                  { value: "relevance", label: t("Relevance") },
                  { value: "name", label: sortByNameLabel() },
                  { value: "localId", label: t("Number") },
                ]}
              />
              <Text style={styles.muted}>{t("Layout")}</Text>
              <Segmented<Layout>
                value={draft.layout}
                onChange={(layout) => setDraft({ ...draft, layout })}
                options={[
                  { value: "2", label: t("2 per row") },
                  { value: "3", label: t("3 per row") },
                  { value: "list", label: t("List") },
                ]}
              />
            </View>
            <View style={[styles.card, { gap: 10 }]}>
              <Text style={styles.muted}>{t("Rarity")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {RARITIES.map((r) => (
                  <Chip key={r} label={r} active={draft.rarity === r} onPress={() => setDraft({ ...draft, rarity: draft.rarity === r ? null : r })} />
                ))}
              </View>
            </View>
          </ScrollView>
          <View style={{ paddingHorizontal: 16 }}>
            <Button
              title={t("Show results")}
              onPress={() => {
                onApply(draft);
                onClose();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
