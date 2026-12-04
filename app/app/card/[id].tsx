// Картка: велике фото, ринкова ціна з джерелом, ціни за джерелами, ціни PSA 9/10 і порада «грейдити чи ні» (лише де є
// PSA-ціни), додати в колекцію (raw або слаб), зберегти у вішліст, теги. Кожен перегляд потрапляє в історію.
// category: Pokémon — як раніше; One Piece, Magic, Yu-Gi-Oh!, Lorcana — ціни raw (JustTCG); спорт — raw і PSA (CardSight AI).
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, addToPortfolio, apiImage, getGradeAdvice, getPrice, removeFromPortfolio } from "../../src/api";
import { asCategory, catalogError, sourceLabel } from "../../src/categories";
import { refreshCollection, useCollection } from "../../src/collection";
import { recordView } from "../../src/history";
import { t, tk } from "../../src/i18n";
import { TAGS, toggleSaved, toggleTag, useMarks, type CardInfo } from "../../src/marks";
import { usePrefs } from "../../src/prefs";
import { SHOW_SOON, comingSoon, toast } from "../../src/toast";
import type { Category, GradeAdvice, PricePoint, PriceResponse } from "../../src/types";
import { Button, Card, Chip, ErrorBox, HeaderAction, IconButton, Loading, Pill, colors, fonts, money, shortDate, styles } from "../../src/ui";

// Ціни PSA 9/10 бекенд бере сам (Pokémon — PokemonPriceTracker, спорт — CardSight AI).
// Імовірності й вартість грейдингу — типові значення [гіпотеза].
const P10 = 0.3;
const P9 = 0.5;
const GRADING_FEE = 25;

const VERDICT = {
  grade: { label: tk("Worth grading"), color: colors.up, icon: "checkmark-circle" },
  borderline: { label: tk("Borderline"), color: colors.warn, icon: "remove-circle" },
  dont_grade: { label: tk("Not worth grading"), color: colors.danger, icon: "close-circle" },
} as const;

const COMPANIES = ["PSA", "BGS", "CGC"];
const GRADES = ["10", "9.5", "9", "8"];

type JaCard = { id: string; name: string; image?: string; set?: { name: string }; localId: string };

export default function CardScreen() {
  const { id, lang, category } = useLocalSearchParams<{ id: string; lang?: string; category?: string }>();
  if (lang === "ja") return <JapaneseCard id={id} />;
  return <CardDetail id={id} category={asCategory(category)} />;
}

function CardDetail({ id, category }: { id: string; category: Category }) {
  const prefs = usePrefs();
  const { data: collection } = useCollection();
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; retry: boolean } | null>(null);
  const [advice, setAdvice] = useState<GradeAdvice | null>(null);
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [slab, setSlab] = useState(false);
  const [company, setCompany] = useState("PSA");
  const [grade, setGrade] = useState("10");

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setPrice(await getPrice(id, category));
    } catch (e) {
      setLoadError(catalogError(e, t("Could not load the price.")));
    }
  }, [id, category]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (price) recordView({ cardId: id, name: price.name, image: apiImage(price.image), setName: price.set_name, lang: "en", category });
  }, [price, id, category]);

  const image = apiImage(price?.image);
  const info: CardInfo | null = price ? { cardId: id, name: price.name, setName: price.set_name, image: image ?? null } : null;

  const mine = useMemo(
    () => collection?.items.filter((i) => i.card_id === id && (i.category ?? "pokemon") === category) ?? [],
    [collection, id, category],
  );
  const usd = price?.raw.find((p) => p.currency === "USD" && p.market !== null);
  const eur = price?.raw.find((p) => p.currency === "EUR" && p.market !== null);
  // Головна ціна — у валюті з налаштувань; якщо такої немає, показуємо іншу.
  const headline: PricePoint | undefined = prefs.currency === "EUR" ? eur ?? usd : usd ?? eur;
  const sources = price?.raw.filter((p) => p.market !== null) ?? [];
  // Порада «грейдити чи ні» — лише якщо є і raw, і обидві ціни PSA (для One Piece, Magic… їх немає).
  const psa9 = price?.graded?.["PSA 9"];
  const psa10 = price?.graded?.["PSA 10"];
  const canAdvise = !!usd?.market && !!psa9 && !!psa10;

  async function checkGrading() {
    if (!canAdvise) return;
    setError(null);
    setAdviceBusy(true);
    try {
      setAdvice(await getGradeAdvice({ card_id: id, category, p10: P10, p9: P9, grading_fee: GRADING_FEE }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not get a grading tip."));
    } finally {
      setAdviceBusy(false);
    }
  }

  async function add() {
    setAdding(true);
    try {
      await addToPortfolio(id, slab ? { grade: { company, grade }, category } : { category });
      await refreshCollection();
      toast(slab ? t("Fresh Catch! Added as {company} {grade}.", { company, grade }) : t("Fresh Catch! Added to your collection."));
      setSlab(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not add the card."));
    } finally {
      setAdding(false);
    }
  }

  async function remove(itemId: number) {
    const text = t("Remove {name} from your collection?", { name: price?.name ?? t("this card") });
    const ok =
      Platform.OS === "web"
        ? window.confirm(text)
        : await new Promise<boolean>((resolve) =>
            Alert.alert(t("Remove card"), text, [
              { text: t("Cancel"), style: "cancel", onPress: () => resolve(false) },
              { text: t("Remove"), style: "destructive", onPress: () => resolve(true) },
            ]),
          );
    if (!ok) return;
    try {
      await removeFromPortfolio(itemId);
      await refreshCollection();
      toast(t("Removed from your collection."));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not remove the card."));
    }
  }

  if (!price && !loadError) return <Loading label={t("Loading prices…")} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: price?.name ?? t("Card"), headerRight: () => (info ? <HeaderAction><SaveButton card={info} /></HeaderAction> : null) }} />
      {loadError && <ErrorBox message={loadError.message} onRetry={loadError.retry ? load : undefined} />}
      {error && <ErrorBox message={error} />}

      {price && (
        <>
          <View style={{ alignItems: "center", paddingVertical: 8 }}>
            {image ? (
              <Image source={{ uri: image }} style={[{ width: 230, height: 321, borderRadius: 14 }, styles.shadow]} contentFit={category === "pokemon" ? "cover" : "contain"} transition={200} />
            ) : (
              // Джерело без фото (One Piece, Magic, Yu-Gi-Oh!, Lorcana — JustTCG): заглушка з назвою і номером.
              <View
                style={{ width: 230, height: 321, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", padding: 18, gap: 10 }}
              >
                <Text style={[styles.h2, { textAlign: "center", color: colors.steel }]} numberOfLines={5}>
                  {price.name}
                </Text>
                {price.number && <Text style={{ fontFamily: fonts.black, fontSize: 18, color: colors.faint }}>#{price.number}</Text>}
                <Text style={[styles.muted, { fontSize: 11 }]}>{t("No photo from the source")}</Text>
              </View>
            )}
          </View>
          <View style={{ alignItems: "center", gap: 4 }}>
            <Text style={[styles.h1, { fontSize: 26, textAlign: "center" }]}>{price.name}</Text>
            <Text style={styles.muted}>{[price.set_name, category === "pokemon" ? id.toUpperCase() : null].filter(Boolean).join(" · ")}</Text>
            {mine.length > 0 && <Pill label={t("In your collection ×{n}", { n: mine.reduce((n, i) => n + i.quantity, 0) })} tone="up" />}
          </View>

          <Card style={{ alignItems: "center", gap: 2 }}>
            <Text style={styles.muted}>{t("Market price · raw")}</Text>
            <Text style={[styles.big, { fontSize: 38, color: colors.navy }]}>{money(headline?.market, headline?.currency)}</Text>
            {headline ? (
              <Text style={styles.muted}>
                {t("Source: {source}", { source: sourceLabel(headline.source) })}
                {headline.updated ? ` · ${t("updated {date}", { date: shortDate(headline.updated) })}` : ""}
                {price.image && price.image_source ? ` · ${t("Photo: {source}", { source: price.image_source })}` : ""}
              </Text>
            ) : (
              <Text style={styles.muted}>{t("No market sales for this card yet.")}</Text>
            )}
          </Card>

          {sources.length > 0 && (
            <Card>
              <Text style={styles.h3}>{t("Prices by source")}</Text>
              {sources.map((p) => (
                <View key={`${p.source}-${p.variant}`} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, gap: 8 }}>
                  <Text style={[styles.body, { flexShrink: 1 }]}>
                    {sourceLabel(p.source)}
                    {p.variant && p.variant !== "normal" ? <Text style={styles.muted}> · {p.variant}</Text> : null}
                  </Text>
                  <Text style={styles.body}>
                    <Text style={styles.muted}>{money(p.low, p.currency)} – </Text>
                    <Text style={{ fontFamily: fonts.extrabold }}>{money(p.market, p.currency)}</Text>
                  </Text>
                </View>
              ))}
              <Text style={[styles.muted, { fontSize: 11 }]}>{t("Low – market. Updated daily.")}</Text>
            </Card>
          )}

          {price.graded && Object.keys(price.graded).length > 0 && (
            <Card>
              <Text style={styles.h3}>{t("Graded prices")}</Text>
              {Object.entries(price.graded).map(([g, value]) => (
                <View key={g} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
                  <Text style={styles.body}>{g}</Text>
                  <Text style={[styles.body, { fontFamily: fonts.extrabold }]}>{money(value)}</Text>
                </View>
              ))}
              {price.graded_source && (
                <Text style={[styles.muted, { fontSize: 11 }]}>{t("Source: {source} · based on eBay sales", { source: price.graded_source })}</Text>
              )}
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Chip label={t("Raw card")} active={!slab} onPress={() => setSlab(false)} />
              <Chip label={t("Graded slab")} active={slab} onPress={() => setSlab(true)} />
            </View>
            {slab && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {COMPANIES.map((c) => (
                    <Chip key={c} label={c} active={company === c} onPress={() => setCompany(c)} />
                  ))}
                </View>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {GRADES.map((g) => (
                    <Chip key={g} label={g} active={grade === g} onPress={() => setGrade(g)} />
                  ))}
                </View>
              </View>
            )}
            <Button
              title={slab ? t("Add {company} {grade} to collection", { company, grade }) : t("Add to my collection")}
              icon="add-circle-outline"
              onPress={add}
              loading={adding}
            />
            {SHOW_SOON && <Button title={t("Set a price alert")} icon="notifications-outline" variant="secondary" onPress={() => comingSoon(t("Price alerts"))} />}
          </Card>

          {info && <TagsCard card={info} />}

          {mine.length > 0 && (
            <Card>
              <Text style={styles.h3}>{t("In your collection")}</Text>
              {mine.map((i) => (
                <View key={i.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
                  <Ionicons name={i.condition === "graded" ? "ribbon" : "copy"} size={16} color={colors.navy} />
                  <Text style={[styles.body, { flex: 1 }]}>
                    {i.condition === "graded" ? `${i.grade_company} ${i.grade}` : t("Raw")} · {t("added {date}", { date: shortDate(i.added_at) })}
                  </Text>
                  <Button title={t("Remove")} variant="danger" small onPress={() => remove(i.id)} />
                </View>
              ))}
            </Card>
          )}

          {canAdvise && (
          <Card style={{ gap: 10 }}>
            <Text style={styles.h3}>{t("Should I grade it?")}</Text>
            <Text style={styles.muted}>
              {t("We use the PSA 9 and PSA 10 prices above, a ${fee} fee and typical odds: PSA 10 — {p10}%, PSA 9 — {p9}%.", {
                fee: GRADING_FEE,
                p10: P10 * 100,
                p9: P9 * 100,
              })}
            </Text>
            <Button title={t("Check")} variant="secondary" icon="calculator-outline" onPress={checkGrading} loading={adviceBusy} />
            {advice && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: 12 }}>
                <Ionicons name={VERDICT[advice.recommendation].icon} size={28} color={VERDICT[advice.recommendation].color} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.h3, { color: VERDICT[advice.recommendation].color }]}>{t(VERDICT[advice.recommendation].label)}</Text>
                  <Text style={styles.muted}>
                    {t("Expected profit {profit} · ROI {roi}%", { profit: money(advice.expected_profit), roi: Math.round(advice.roi * 100) })}
                  </Text>
                </View>
              </View>
            )}
          </Card>
          )}
          {/* price.notes — службові примітки бекенду (українською, для розробників), користувачу не показуємо. */}
        </>
      )}
    </ScrollView>
  );
}

/** Японські картки: каталог TCGdex є, а ринкових цін на бекенді поки немає. */
function JapaneseCard({ id }: { id: string }) {
  const [card, setCard] = useState<JaCard | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch(`https://api.tcgdex.net/v2/ja/cards/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setCard, () => setError(true));
  }, [id]);
  useEffect(() => {
    if (card) recordView({ cardId: id, name: card.name, image: card.image ? `${card.image}/low.webp` : null, setName: card.set?.name, lang: "ja" });
  }, [card, id]);
  if (error) return <ErrorBox message={t("Couldn't load this card.")} />;
  if (!card) return <Loading />;
  const info: CardInfo = { cardId: id, name: card.name, setName: card.set?.name ?? null, image: card.image ? `${card.image}/high.webp` : null };
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: card.name, headerRight: () => <HeaderAction><SaveButton card={info} /></HeaderAction> }} />
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        {card.image && (
          <Image source={{ uri: `${card.image}/high.webp` }} style={[{ width: 230, height: 321, borderRadius: 14 }, styles.shadow]} contentFit="cover" />
        )}
      </View>
      <View style={{ alignItems: "center", gap: 4 }}>
        <Text style={[styles.h1, { fontSize: 26 }]}>{card.name}</Text>
        <Text style={styles.muted}>{[card.set?.name, `#${card.localId}`].filter(Boolean).join(" · ")}</Text>
      </View>
      <Card style={{ alignItems: "center", gap: 8 }}>
        <Ionicons name="time-outline" size={26} color={colors.steel} />
        <Text style={styles.h3}>{t("Japanese prices are coming")}</Text>
        <Text style={[styles.muted, { textAlign: "center" }]}>
          {t("We're adding a price source for Japanese cards. Scan the English version for a price today.")}
        </Text>
        {SHOW_SOON && <Button title={t("Notify me")} variant="secondary" icon="notifications-outline" onPress={() => comingSoon(t("Japanese prices"))} />}
      </Card>
      <TagsCard card={info} />
      <Button title={t("Back")} variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

/** Закладка в шапці: зберегти картку у вішліст. */
function SaveButton({ card }: { card: CardInfo }) {
  const { items } = useMarks();
  const saved = items.get(card.cardId)?.saved ?? false;
  return (
    <IconButton
      icon={saved ? "bookmark" : "bookmark-outline"}
      label={saved ? t("Remove from saved") : t("Save card")}
      onPress={() =>
        toggleSaved(card).then(
          () => toast(saved ? t("Removed from saved.") : t("Saved. Find it in Collection → Saved.")),
          (e) => toast(e instanceof ApiError ? e.message : t("Couldn't save the card.")),
        )
      }
    />
  );
}

/** Теги: друзі бачать їх у профілі — так знаходять, з ким обмінятися. */
function TagsCard({ card }: { card: CardInfo }) {
  const { items } = useMarks();
  const mark = items.get(card.cardId);
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={styles.h3}>{t("Tags")}</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{t("Friends see these on your profile")}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {TAGS.map((tag) => {
          const active = mark?.tags.includes(tag.value) ?? false;
          return (
            <Pressable
              key={tag.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => toggleTag(card, tag.value).catch((e) => toast(e instanceof ApiError ? e.message : t("Couldn't update tags.")))}
              style={[styles.chip, { flexDirection: "row", alignItems: "center", gap: 6 }, active && { backgroundColor: colors.hero, borderColor: colors.hero }]}
            >
              <Ionicons name={tag.icon} size={14} color={active ? colors.gold : colors.muted} />
              <Text style={[styles.chipText, active && { color: "#FFFFFF" }]}>{t(tag.label)}</Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
