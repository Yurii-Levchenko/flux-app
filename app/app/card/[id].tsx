// Картка: велике фото, ринкова ціна з джерелом, ціни за джерелами, ціни PSA 9/10 і порада «грейдити чи ні» (лише де є
// PSA-ціни), історія цін (Pokémon, Trader), додати в колекцію (raw або слаб), зберегти у вішліст, теги. Кожен перегляд потрапляє в історію.
// Без тарифу (після безкоштовних сканів) видно ринкову ціну й ціни за джерелами; PSA-ціни, порада й колекція — під замком Pro.
// category: Pokémon — як раніше; One Piece, Magic, Yu-Gi-Oh!, Lorcana — ціни raw (JustTCG); спорт — raw і PSA (CardSight AI).
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddToCollectionSheet, type VariantOption } from "../../src/AddToCollection";
import { Alert, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, apiImage, getGradeAdvice, getPrice, removeFromPortfolio } from "../../src/api";
import { asCategory, catalogError, sourceLabel } from "../../src/categories";
import { refreshCollection, useCollection } from "../../src/collection";
import { recordView } from "../../src/history";
import { t, tk, tn } from "../../src/i18n";
import { TAGS, toggleSaved, toggleTag, useMarks, type CardInfo } from "../../src/marks";
import { useMoney } from "../../src/currency";
import { usePrefs } from "../../src/prefs";
import { MarketSpread } from "../../src/MarketSpread";
import { freeScansLeft, openPaywall } from "../../src/plans";
import { PriceHistory, UnlockButton } from "../../src/PriceHistory";
import { useSession } from "../../src/supabase";
import { SheetCloseButton, useShownAsSheet } from "../../src/sheetBack";
import { SHOW_SOON, comingSoon, toast } from "../../src/toast";
import type { CardCondition, Category, GradeAdvice, PricePoint, PriceResponse } from "../../src/types";
import { Button, Card, Chip, ErrorBox, HeaderAction, IconButton, Loading, Meta, Pill, colors, fonts, shortDate, styles } from "../../src/ui";

// Ціни PSA 9/10, тариф PSA за вартістю картки й доставку бекенд бере сам (POST /grade-advice).
// Шанси PSA 10 / PSA 9 — за станом, який обрав користувач [гіпотеза].
const CONDITIONS: { value: CardCondition; label: string }[] = [
  { value: "mint", label: tk("Flawless") },
  { value: "near_mint", label: tk("Near mint") },
  { value: "worn", label: tk("Visible wear") },
];

// Колір беремо в рендері: `colors` міняється з темою, а константа модуля застигла б у світлій палітрі.
const VERDICT = {
  grade: { label: tk("Worth grading"), tone: "up", icon: "checkmark-circle" },
  borderline: { label: tk("Borderline"), tone: "warn", icon: "remove-circle" },
  dont_grade: { label: tk("Not worth grading"), tone: "danger", icon: "close-circle" },
} as const;

const MASK = "•••";


/** Варіант друку з API («reverseHolofoil») — людською мовою. Невідомі — як є. */
const VARIANTS: Record<string, string> = {
  holofoil: tk("Holo"),
  reverseHolofoil: tk("Reverse holo"),
  "1stEditionHolofoil": tk("1st Edition holo"),
  "1stEditionNormal": tk("1st Edition"),
  unlimitedHolofoil: tk("Unlimited holo"),
};
function variantLabel(v: string): string {
  return VARIANTS[v] ? t(VARIANTS[v]) : v;
}


/** «TCGdex (SV9 #033)» — фото того самого арту з іншого випуску: «SV9 #033» — посилання на ту картку.
 * Старий формат кешу «TCGdex · same art, SV9 #033» теж розуміємо. */
function PhotoCredit({ source }: { source: string }) {
  const m = source.match(/^(.+?) (?:\((.+)\)|· same art, (.+))$/);
  const style = [styles.muted, { fontSize: 11 }];
  if (!m) return <Text style={style}>{t("Photo: {source}", { source })}</Text>;
  const print = (m[2] ?? m[3]).trim();
  const otherId = print.replace(/ #/, "-"); // «SV9 #033» → «SV9-033», id картки в TCGdex
  const [before, after = ""] = t("Photo of the same art from {print}, {source}", { print: "\u0000", source: m[1] }).split("\u0000");
  return (
    <Text style={style}>
      {before}
      <Text
        accessibilityRole="link"
        style={{ color: colors.navy, fontFamily: fonts.bold }}
        onPress={() => router.push({ pathname: "/card/[id]", params: { id: otherId } })}
      >
        {print}
      </Text>
      {after}
    </Text>
  );
}

export default function CardScreen() {
  // lang=ja лишився в посиланнях на японські картки: ціну й дані для них бекенд бере з японського TCGdex.
  const { id, category } = useLocalSearchParams<{ id: string; category?: string }>();
  const asSheet = useShownAsSheet();
  return (
    <>
      {/* Тут, а не в CardDetail: кнопка потрібна й поки ціна вантажиться. */}
      <Stack.Screen options={{ headerLeft: asSheet ? () => <SheetCloseButton /> : undefined }} />
      <CardDetail id={id} category={asCategory(category)} />
    </>
  );
}

function CardDetail({ id, category }: { id: string; category: Category }) {
  const prefs = usePrefs();
  const fmt = useMoney();
  const free = prefs.plan === "free"; // без тарифу: PSA-ціни, порада й колекція закриті замком Basic
  const { data: collection } = useCollection();
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; retry: boolean } | null>(null);
  const [advice, setAdvice] = useState<GradeAdvice | null>(null);
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [condition, setCondition] = useState<CardCondition>("near_mint");
  const [adding, setAdding] = useState(false);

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
    if (price) recordView({ cardId: id, name: price.name, image: apiImage(price.image), setName: price.set_name, lang: price.lang ?? "en", category });
  }, [price, id, category]);

  const image = apiImage(price?.image);
  const info: CardInfo | null = price ? { cardId: id, name: price.name, setName: price.set_name, image: image ?? null, category } : null;

  // Варіанти друку з ринковою ціною в USD для шторки «Додати», найдешевший перший.
  const variants = useMemo<VariantOption[]>(() => {
    const seen = new Map<string, VariantOption>();
    for (const p of price?.raw ?? []) {
      if (p.currency !== "USD" || p.market == null) continue;
      const v = p.variant ?? "normal";
      if (!seen.has(v)) seen.set(v, { value: v, label: v === "normal" ? t("Normal") : variantLabel(v), usd: p.market });
    }
    return [...seen.values()].sort((a, b) => (a.usd ?? 0) - (b.usd ?? 0));
  }, [price]);

  const mine = useMemo(
    () => collection?.items.filter((i) => i.card_id === id && (i.category ?? "pokemon") === category) ?? [],
    [collection, id, category],
  );
  const usd = price?.raw.find((p) => p.currency === "USD" && p.market !== null);
  const eur = price?.raw.find((p) => p.currency === "EUR" && p.market !== null);
  // Ціни джерел як є; перерахунок EUR→USD від бекенду не показуємо — застосунок перераховує сам у валюту з налаштувань.
  const sources = price?.raw.filter((p) => p.market !== null && !p.source.includes("EUR→USD")) ?? [];
  // Головна ціна — з джерела у валюті з налаштувань; якщо такого немає — інше джерело, перераховане («≈»).
  const headline: PricePoint | undefined = sources.find((p) => p.currency === prefs.currency) ?? sources[0];
  // Порада «грейдити чи ні» — лише якщо є і raw, і обидві ціни PSA (для One Piece, Magic… їх немає).
  const psa9 = price?.graded?.["PSA 9"];
  const psa10 = price?.graded?.["PSA 10"];
  const canAdvise = !!usd?.market && !!psa9 && !!psa10;

  async function checkGrading() {
    if (!canAdvise) return;
    setAdviceBusy(true);
    try {
      setAdvice(await getGradeAdvice({ card_id: id, category, condition }));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Could not get a grading tip."));
    } finally {
      setAdviceBusy(false);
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
      toast(e instanceof ApiError ? e.message : t("Could not remove the card."));
    }
  }

  if (!price && !loadError) return <Loading label={t("Loading prices…")} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: price?.name ?? t("Card"), headerRight: () => (info ? <HeaderAction><SaveButton card={info} /></HeaderAction> : null) }} />
      {loadError && <ErrorBox message={loadError.message} onRetry={loadError.retry ? load : undefined} />}

      {price && (
        <>
          <View style={{ alignItems: "center", paddingVertical: 8 }}>
            {image ? (
              <Image
                source={{ uri: image }}
                style={[{ width: 230, height: 321, borderRadius: 14 }, category === "pokemon" && { backgroundColor: colors.surfaceAlt }, styles.shadow]}
                contentFit={category === "pokemon" ? "cover" : "contain"}
                transition={200}
              />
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
            <Meta
              center
              text={price.set_name}
              tag={price.number ? `#${price.number}` : category === "pokemon" ? id.toUpperCase() : null}
              // Сет Pokémon — частина id картки («base1-4» → «base1»); сторінки сетів інших категорій мають свої id.
              onTextPress={
                category === "pokemon" && id.includes("-")
                  ? () => router.push({ pathname: "/set/[id]", params: { id: id.slice(0, id.lastIndexOf("-")), lang: price.lang ?? "en" } })
                  : undefined
              }
            />
            {mine.length > 0 && <Pill label={t("In your collection ×{n}", { n: mine.reduce((n, i) => n + i.quantity, 0) })} tone="up" />}
          </View>

          <Card style={{ alignItems: "center", gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={styles.muted}>{t("Market price")}</Text>
              <Pill label={t("Raw")} tone="muted" />
            </View>
            <Text style={[styles.big, { fontSize: 38, color: colors.navy }]}>{fmt(headline?.market, headline?.currency)}</Text>
            {headline ? (
              <Text style={[styles.muted, { textAlign: "center" }]}>
                {headline.updated
                  ? t("{source}, updated {date}", { source: sourceLabel(headline.source), date: shortDate(headline.updated) })
                  : sourceLabel(headline.source)}
              </Text>
            ) : (
              <Text style={styles.muted}>{t("No market sales for this card yet.")}</Text>
            )}
            {price.image && price.image_source ? (
              <PhotoCredit source={price.image_source} />
            ) : null}
          </Card>

          {free && <FreeScansCard left={freeScansLeft(prefs)} />}

          {sources.length > 0 && (
            <Card>
              <Text style={styles.h3}>{t("Prices by source")}</Text>
              {sources.map((p) => (
                <View key={`${p.source}-${p.variant}`} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, flexWrap: "wrap" }}>
                    <Text style={styles.body}>{sourceLabel(p.source)}</Text>
                    {p.variant && p.variant !== "normal" ? <Pill label={variantLabel(p.variant)} tone="muted" /> : null}
                  </View>
                  <Text style={styles.body}>
                    <Text style={styles.muted}>{fmt(p.low, p.currency)} – </Text>
                    <Text style={{ fontFamily: fonts.extrabold }}>{fmt(p.market, p.currency, false)}</Text>
                  </Text>
                </View>
              ))}
              <Text style={[styles.muted, { fontSize: 11 }]}>{t("Low – market. Updated daily.")}</Text>
            </Card>
          )}

          {price.graded && Object.keys(price.graded).length > 0 && (
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={styles.h3}>{t("Graded prices")}</Text>
                {free && <UnlockButton tier="pro" from="graded-prices" />}
              </View>
              {Object.entries(price.graded).map(([g, value]) => (
                <View key={g} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
                  <Text style={styles.body}>{g}</Text>
                  <Text style={[styles.body, { fontFamily: fonts.extrabold, color: free ? colors.faint : colors.text }]}>{free ? MASK : fmt(value, "USD")}</Text>
                </View>
              ))}
              {price.graded_source && (
                <Text style={[styles.muted, { fontSize: 11 }]}>{t("Based on eBay sales, via {source}", { source: price.graded_source })}</Text>
              )}
            </Card>
          )}

          {canAdvise && (
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={styles.h3}>{t("Should I grade it?")}</Text>
              {free && <UnlockButton tier="pro" from="grade-advice" />}
            </View>
            <Text style={styles.muted}>
              {t("We use the PSA 9 and PSA 10 prices above, PSA's fee for this card's value, shipping and odds for its condition.")}
            </Text>
            {free ? (
              <LockedVerdict />
            ) : (
              <>
                <View style={{ gap: 6 }}>
                  <Text style={[styles.muted, { fontFamily: fonts.bold, color: colors.text }]}>{t("Card condition")}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {CONDITIONS.map((c) => (
                      <Chip
                        key={c.value}
                        label={t(c.label)}
                        active={condition === c.value}
                        onPress={() => {
                          setCondition(c.value);
                          setAdvice(null); // старий вердикт рахували для іншого стану
                        }}
                      />
                    ))}
                  </View>
                </View>
                <Button title={t("Check")} variant="secondary" icon="calculator-outline" onPress={checkGrading} loading={adviceBusy} />
              </>
            )}
            {advice && <Verdict advice={advice} profit={fmt(advice.expected_profit, "USD")} usd={(v) => fmt(v, "USD")} />}
          </Card>
          )}

          <Card style={{ gap: 10 }}>
            {/* Деталі (стан, грейд, ціна, дата, нотатка) — у шторці: кнопка лишається одна. */}
            <Button
              title={free ? t("Add to collection with Basic") : t("Add to my collection")}
              icon={free ? "lock-closed" : "add-circle-outline"}
              onPress={free ? () => openPaywall("pro", "collection") : () => setAdding(true)}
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
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <Text style={styles.body}>{i.condition === "graded" ? `${i.grade_company} ${i.grade}` : i.raw_condition ?? t("Raw")}</Text>
                      {i.quantity > 1 && <Pill label={`×${i.quantity}`} tone="muted" />}
                      {i.variant && i.variant !== "normal" ? <Pill label={variantLabel(i.variant)} tone="muted" /> : null}
                    </View>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {i.acquired_on ? t("Got it {date}", { date: shortDate(i.acquired_on) }) : t("Added {date}", { date: shortDate(i.added_at) })}
                    </Text>
                    {i.note ? <Text style={[styles.muted, { fontSize: 12, fontStyle: "italic" }]} numberOfLines={3}>{i.note}</Text> : null}
                  </View>
                  <Button title={t("Remove")} variant="danger" small onPress={() => remove(i.id)} />
                </View>
              ))}
            </Card>
          )}

          <AddToCollectionSheet
            visible={adding}
            onClose={() => setAdding(false)}
            cardId={id}
            category={category}
            name={price.name}
            subtitle={price.number ? `${price.set_name ?? ""} #${price.number}`.trim() : price.set_name ?? null}
            image={image ?? null}
            variants={variants}
          />

          {/* Заблоковані Trader-блоки — після основних дій, щоб не відсували ціну PSA, пораду й «Add». */}
          <MarketSpread raw={price.raw} />
          {category === "pokemon" && <PriceHistory cardId={id} trend={price.trend} />}
          {/* price.notes — службові примітки бекенду (українською, для розробників), користувачу не показуємо. */}
        </>
      )}
    </ScrollView>
  );
}

/** Вердикт «грейдити чи ні» — кульмінація картки: тонована плашка, великий висновок і очікуваний прибуток. */
function Verdict({ advice, profit, usd }: { advice: GradeAdvice; profit: string; usd: (v: number) => string }) {
  const v = VERDICT[advice.recommendation];
  const tone = {
    up: { fg: colors.up, bg: colors.upSoft },
    warn: { fg: colors.warn, bg: colors.creamSoft },
    danger: { fg: colors.danger, bg: colors.dangerSoft },
  }[v.tone];
  return (
    <View accessibilityRole="summary" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: tone.bg, borderRadius: 16, padding: 14 }}>
      <Ionicons name={v.icon} size={40} color={tone.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.h2, { color: tone.fg }]}>{t(v.label)}</Text>
        <Text style={[styles.body, { color: colors.text }]}>
          {t("Expected profit {profit}, ROI {roi}%", { profit, roi: Math.round(advice.roi * 100) })}
        </Text>
        {advice.grading_fee != null && advice.p10 != null && advice.p9 != null && (
          <Text style={[styles.muted, { fontSize: 12 }]}>
            {advice.service_level
              ? t("PSA {tier} {fee} + shipping {shipping} · PSA 10 — {p10}%, PSA 9 — {p9}%", {
                  tier: advice.service_level,
                  fee: usd(advice.grading_fee),
                  shipping: usd(advice.shipping_and_other ?? 0),
                  p10: Math.round(advice.p10 * 100),
                  p9: Math.round(advice.p9 * 100),
                })
              : t("Grading {fee} · PSA 10 — {p10}%, PSA 9 — {p9}%", {
                  fee: usd(advice.grading_fee),
                  p10: Math.round(advice.p10 * 100),
                  p9: Math.round(advice.p9 * 100),
                })}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Без тарифу: каркас вердикту, як у кроці онбордингу «Grade or not?», — видно, що саме відкриє Basic. */
function LockedVerdict() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("Unlock with Basic")}
      onPress={() => openPaywall("pro", "grade-advice")}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 14 }, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name="lock-closed" size={28} color={colors.faint} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.h2, { color: colors.faint }]}>{t("Verdict")} {MASK}</Text>
        <Text style={styles.muted}>{t("Expected profit {profit}, ROI {roi}%", { profit: MASK, roi: MASK })}</Text>
      </View>
    </Pressable>
  );
}

/** Без тарифу: скільки безкоштовних сканів лишилось і куди далі — ще скан або trial. */
function FreeScansCard({ left }: { left: number }) {
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h3}>{left > 0 ? tn(left, "{n} free scan left", "{n} free scans left") : t("No free scans left")}</Text>
      <Text style={styles.muted}>
        {t("Basic adds unlimited scans, PSA 9 & 10 prices and grading advice. Try it free for 7 days.")}
      </Text>
      <Button title={t("Try Basic free for 7 days")} icon="diamond" variant="gold" onPress={() => openPaywall("pro", "free-scans")} />
      {left > 0 && <Button title={t("Scan another")} icon="scan" variant="secondary" onPress={() => router.replace("/scan")} />}
    </Card>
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

/** Теги: видно в публічному профілі (будь-кому, хто його відкриє) — так знаходять, з ким обмінятися.
 *  Гість теги теж ставить, але профілю в нього немає — вони лише на пристрої, поки не увійде. */
function TagsCard({ card }: { card: CardInfo }) {
  const { items } = useMarks();
  const session = useSession();
  const mark = items.get(card.cardId);
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={styles.h3}>{t("Tags")}</Text>
        <Text style={[styles.muted, { fontSize: 12, flexShrink: 1, textAlign: "right" }]}>
          {session ? t("Shown on your public profile") : t("Log in to show them on your profile")}
        </Text>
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
