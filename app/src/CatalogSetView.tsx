// Сет з нашого бекенду (One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG; спорт — CardSight AI): картки сторінками,
// пошук серед завантажених, «є в колекції». Стани: завантаження, порожньо, помилка джерела з повтором.
import { Stack } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text } from "react-native";

import { apiImage, getSetCards } from "./api";
import { CardGrid } from "./cards";
import { catalogError, categoryLabel } from "./categories";
import { useCollection } from "./collection";
import { useMoney } from "./currency";
import { t, tn } from "./i18n";
import type { CatalogCard, Category } from "./types";
import { SaveSetButton } from "./sets";
import { Button, Card, EmptyState, ErrorBox, HeaderAction, Loading, SearchField, styles } from "./ui";

export function CatalogSetView({ id, category, name, logo }: { id: string; category: Category; name?: string; logo?: string }) {
  const fmt = useMoney();
  const { data } = useCollection();
  const [cards, setCards] = useState<CatalogCard[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [query, setQuery] = useState("");

  async function loadPage(offset: number) {
    setBusy(true);
    setError(null);
    try {
      const page = await getSetCards(category, id, offset);
      setCards((prev) => (offset === 0 ? page.cards : [...(prev ?? []), ...page.cards]));
      setNext(page.next_offset);
    } catch (e) {
      setError(catalogError(e, t("Couldn't load this set.")));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setCards(null);
    loadPage(0);
  }, [id, category]);

  const owned = useMemo(
    () => new Set(data?.items.filter((i) => (i.category ?? "pokemon") === category).map((i) => i.card_id) ?? []),
    [data, category],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const list = sortForBrowsing(cards ?? []);
    if (!q) return list;
    return list.filter((c) => c.name.toLowerCase().includes(q) || (c.number ?? "").toLowerCase().includes(q));
  }, [cards, query]);

  const title = name ?? cards?.[0]?.set_name ?? t("Set");
  const retry = () => loadPage(cards ? next ?? 0 : 0);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <HeaderAction>
              {/* Іконку сету зберігаємо лише зі Scryfall (Magic) — інші адреси бекенд не прийме. */}
              <SaveSetButton set={{ setId: id, lang: "en", name: title, category, logo: logo?.startsWith("https://svgs.scryfall.io/") ? logo : null }} />
            </HeaderAction>
          ),
        }}
      />
      <Card style={{ alignItems: "center", gap: 6, paddingVertical: 18 }}>
        <Text style={[styles.h2, { textAlign: "center" }]}>{title}</Text>
        <Text style={styles.muted}>{categoryLabel(category)}</Text>
      </Card>

      {cards && cards.length > 0 && (
        <SearchField value={query} onChangeText={setQuery} placeholder={t("Search loaded cards by name or #")} />
      )}
      {error && <ErrorBox message={error.message} onRetry={error.retry ? retry : undefined} />}
      {!cards && !error && <Loading label={t("Loading cards…")} />}
      {cards && cards.length === 0 && !next && !error && (
        <EmptyState art="cards" title={t("No cards in this set yet")} text={t("The source hasn't listed cards for this set.")} />
      )}
      {cards && cards.length > 0 && shown.length === 0 && (
        <EmptyState art="search" title={t("No cards match")} text={t("Try a different name or card number.")} />
      )}
      {cards && cards.length > 0 && <Text style={styles.muted}>{tn(cards.length, "{n} card loaded", "{n} cards loaded")}</Text>}

      <CardGrid
        layout="3"
        cards={shown.map((c) => ({
          key: c.id,
          cardId: c.id,
          name: c.name,
          image: apiImage(c.image),
          subtitle: [c.number ? `#${c.number}` : null, c.rarity].filter(Boolean).join(" · ") || undefined,
          number: c.number ? `#${c.number}` : undefined,
          price: c.price !== null ? fmt(c.price, "USD") : undefined,
          owned: owned.has(c.id),
          category,
        }))}
      />
      {cards && next !== null && !error && (
        <Button title={t("Load more cards")} variant="secondary" loading={busy} onPress={() => loadPage(next)} />
      )}
    </ScrollView>
  );
}

/** Спершу картки з фото, потім без; у кожній групі — дорожчі вище. Без ціни (спорт) — у порядку джерела.
 * Сортуємо вже завантажене: після «Завантажити ще» нові картки стають на своє місце. */
function sortForBrowsing(cards: CatalogCard[]): CatalogCard[] {
  return [...cards].sort((a, b) => Number(!a.image) - Number(!b.image) || (b.price ?? -1) - (a.price ?? -1));
}
