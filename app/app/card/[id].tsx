// Картка: велике фото, ринкова ціна з джерелом, ціни за джерелами, порада «грейдити чи ні», додати в колекцію (raw або слаб),
// зберегти у вішліст, теги («шукаю», «продаю», «обміняю»…). Кожен перегляд потрапляє в історію.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, addToPortfolio, getGradeAdvice, getPrice, removeFromPortfolio } from "../../src/api";
import { refreshCollection, useCollection } from "../../src/collection";
import { recordView } from "../../src/history";
import { TAGS, toggleSaved, toggleTag, useMarks, type CardInfo } from "../../src/marks";
import { usePrefs } from "../../src/prefs";
import { comingSoon, toast } from "../../src/toast";
import type { GradeAdvice, PricePoint, PriceResponse } from "../../src/types";
import { Button, Card, Chip, ErrorBox, IconButton, Loading, Pill, colors, fonts, money, shortDate, styles } from "../../src/ui";

// Поки ціни PSA 9/10 не підключені на бекенді, беремо їх від користувача (див. CONTRACT.md).
// Імовірності й вартість грейдингу — типові значення [гіпотеза], користувач може змінити ціни.
const P10 = 0.3;
const P9 = 0.5;
const GRADING_FEE = 25;

const VERDICT = {
  grade: { label: "Worth grading", color: colors.up, icon: "checkmark-circle" },
  borderline: { label: "Borderline", color: colors.warn, icon: "remove-circle" },
  dont_grade: { label: "Not worth grading", color: colors.danger, icon: "close-circle" },
} as const;

const COMPANIES = ["PSA", "BGS", "CGC"];
const GRADES = ["10", "9.5", "9", "8"];

type JaCard = { id: string; name: string; image?: string; set?: { name: string }; localId: string };

export default function CardScreen() {
  const { id, lang } = useLocalSearchParams<{ id: string; lang?: string }>();
  if (lang === "ja") return <JapaneseCard id={id} />;
  return <CardDetail id={id} />;
}

function CardDetail({ id }: { id: string }) {
  const prefs = usePrefs();
  const { data: collection } = useCollection();
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [psa9, setPsa9] = useState("");
  const [psa10, setPsa10] = useState("");
  const [advice, setAdvice] = useState<GradeAdvice | null>(null);
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [slab, setSlab] = useState(false);
  const [company, setCompany] = useState("PSA");
  const [grade, setGrade] = useState("10");

  const load = useCallback(async () => {
    setError(null);
    try {
      setPrice(await getPrice(id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the price.");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (price) recordView({ cardId: id, name: price.name, image: price.image, setName: price.set_name, lang: "en" });
  }, [price, id]);

  const info: CardInfo | null = price ? { cardId: id, name: price.name, setName: price.set_name, image: price.image } : null;

  const mine = useMemo(() => collection?.items.filter((i) => i.card_id === id) ?? [], [collection, id]);
  const usd = price?.raw.find((p) => p.currency === "USD" && p.market !== null);
  const eur = price?.raw.find((p) => p.currency === "EUR" && p.market !== null);
  // Головна ціна — у валюті з налаштувань; якщо такої немає, показуємо іншу.
  const headline: PricePoint | undefined = prefs.currency === "EUR" ? eur ?? usd : usd ?? eur;
  const sources = price?.raw.filter((p) => p.market !== null) ?? [];

  async function checkGrading() {
    if (!usd?.market) return;
    const p9 = Number(psa9);
    const p10 = Number(psa10);
    if (!(p9 > 0 && p10 > 0)) {
      setError("Enter PSA 9 and PSA 10 prices to get a grading tip.");
      return;
    }
    setError(null);
    setAdviceBusy(true);
    try {
      setAdvice(await getGradeAdvice({ raw_price: usd.market, psa9_price: p9, psa10_price: p10, p10: P10, p9: P9, grading_fee: GRADING_FEE }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not get a grading tip.");
    } finally {
      setAdviceBusy(false);
    }
  }

  async function add() {
    setAdding(true);
    try {
      await addToPortfolio(id, slab ? { grade: { company, grade } } : {});
      await refreshCollection();
      toast(slab ? `Fresh Catch! Added as ${company} ${grade}.` : "Fresh Catch! Added to your collection.");
      setSlab(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add the card.");
    } finally {
      setAdding(false);
    }
  }

  async function remove(itemId: number) {
    const text = `Remove ${price?.name ?? "this card"} from your collection?`;
    const ok =
      Platform.OS === "web"
        ? window.confirm(text)
        : await new Promise<boolean>((resolve) =>
            Alert.alert("Remove card", text, [
              { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: "Remove", style: "destructive", onPress: () => resolve(true) },
            ]),
          );
    if (!ok) return;
    try {
      await removeFromPortfolio(itemId);
      await refreshCollection();
      toast("Removed from your collection.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not remove the card.");
    }
  }

  if (!price && !error) return <Loading label="Loading prices…" />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: price?.name ?? "Card", headerRight: () => (info ? <SaveButton card={info} /> : null) }} />
      {error && <ErrorBox message={error} onRetry={price ? undefined : load} />}

      {price && (
        <>
          <View style={{ alignItems: "center", paddingVertical: 8 }}>
            {price.image ? (
              <Image source={{ uri: price.image }} style={[{ width: 230, height: 321, borderRadius: 14 }, styles.shadow]} contentFit="cover" transition={200} />
            ) : (
              <View style={{ width: 230, height: 321, borderRadius: 14, backgroundColor: colors.surfaceAlt }} />
            )}
          </View>
          <View style={{ alignItems: "center", gap: 4 }}>
            <Text style={[styles.h1, { fontSize: 26, textAlign: "center" }]}>{price.name}</Text>
            <Text style={styles.muted}>{[price.set_name, id.toUpperCase()].filter(Boolean).join(" · ")}</Text>
            {mine.length > 0 && <Pill label={`In your collection ×${mine.reduce((n, i) => n + i.quantity, 0)}`} tone="up" />}
          </View>

          <Card style={{ alignItems: "center", gap: 2 }}>
            <Text style={styles.muted}>Market price · raw</Text>
            <Text style={[styles.big, { fontSize: 38, color: colors.navy }]}>{money(headline?.market, headline?.currency)}</Text>
            {headline ? (
              <Text style={styles.muted}>
                {headline.source.replace(" (via TCGdex)", "")}
                {headline.updated ? ` · updated ${shortDate(headline.updated)}` : ""}
              </Text>
            ) : (
              <Text style={styles.muted}>No market sales for this card yet.</Text>
            )}
          </Card>

          {sources.length > 0 && (
            <Card>
              <Text style={styles.h3}>Prices by source</Text>
              {sources.map((p) => (
                <View key={`${p.source}-${p.variant}`} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, gap: 8 }}>
                  <Text style={[styles.body, { flexShrink: 1 }]}>
                    {p.source.replace(" (via TCGdex)", "")}
                    {p.variant && p.variant !== "normal" ? <Text style={styles.muted}> · {p.variant}</Text> : null}
                  </Text>
                  <Text style={styles.body}>
                    <Text style={styles.muted}>{money(p.low, p.currency)} – </Text>
                    <Text style={{ fontFamily: fonts.extrabold }}>{money(p.market, p.currency)}</Text>
                  </Text>
                </View>
              ))}
              <Text style={[styles.muted, { fontSize: 11 }]}>Low – market. Updated daily.</Text>
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Chip label="Raw card" active={!slab} onPress={() => setSlab(false)} />
              <Chip label="Graded slab" active={slab} onPress={() => setSlab(true)} />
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
              title={slab ? `Add ${company} ${grade} to collection` : "Add to my collection"}
              icon="add-circle-outline"
              onPress={add}
              loading={adding}
            />
            <Button title="Set a price alert" icon="notifications-outline" variant="secondary" onPress={() => comingSoon("Price alerts")} />
          </Card>

          {info && <TagsCard card={info} />}

          {mine.length > 0 && (
            <Card>
              <Text style={styles.h3}>In your collection</Text>
              {mine.map((i) => (
                <View key={i.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
                  <Ionicons name={i.condition === "graded" ? "ribbon" : "copy"} size={16} color={colors.navy} />
                  <Text style={[styles.body, { flex: 1 }]}>
                    {i.condition === "graded" ? `${i.grade_company} ${i.grade}` : "Raw"} · added {shortDate(i.added_at)}
                  </Text>
                  <Button title="Remove" variant="danger" small onPress={() => remove(i.id)} />
                </View>
              ))}
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <Text style={styles.h3}>Should I grade it?</Text>
            <Text style={styles.muted}>
              Enter recent PSA 9 and PSA 10 sale prices. We assume a ${GRADING_FEE} fee and typical odds: PSA 10 — {P10 * 100}%, PSA 9 — {P9 * 100}%.
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {/* minWidth: 0 — у вебі поле має природну ширину і без цього вилазить за край картки */}
              <TextInput
                style={[styles.input, { flex: 1, minWidth: 0 }]}
                placeholderTextColor={colors.faint}
                placeholder="PSA 9, $"
                keyboardType="decimal-pad"
                value={psa9}
                onChangeText={setPsa9}
              />
              <TextInput
                style={[styles.input, { flex: 1, minWidth: 0 }]}
                placeholderTextColor={colors.faint}
                placeholder="PSA 10, $"
                keyboardType="decimal-pad"
                value={psa10}
                onChangeText={setPsa10}
              />
            </View>
            <Button title="Check" variant="secondary" icon="calculator-outline" onPress={checkGrading} loading={adviceBusy} disabled={!usd?.market} />
            {advice && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surfaceAlt, borderRadius: 14, padding: 12 }}>
                <Ionicons name={VERDICT[advice.recommendation].icon} size={28} color={VERDICT[advice.recommendation].color} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.h3, { color: VERDICT[advice.recommendation].color }]}>{VERDICT[advice.recommendation].label}</Text>
                  <Text style={styles.muted}>
                    Expected profit {money(advice.expected_profit)} · ROI {Math.round(advice.roi * 100)}%
                  </Text>
                </View>
              </View>
            )}
          </Card>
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
  if (error) return <ErrorBox message="Couldn't load this card." />;
  if (!card) return <Loading />;
  const info: CardInfo = { cardId: id, name: card.name, setName: card.set?.name ?? null, image: card.image ? `${card.image}/high.webp` : null };
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: card.name, headerRight: () => <SaveButton card={info} /> }} />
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
        <Text style={styles.h3}>Japanese prices are coming</Text>
        <Text style={[styles.muted, { textAlign: "center" }]}>
          We&apos;re adding a price source for Japanese cards. Scan the English version for a price today.
        </Text>
        <Button title="Notify me" variant="secondary" icon="notifications-outline" onPress={() => comingSoon("Japanese prices")} />
      </Card>
      <TagsCard card={info} />
      <Button title="Back" variant="ghost" onPress={() => router.back()} />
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
      label={saved ? "Remove from saved" : "Save card"}
      onPress={() =>
        toggleSaved(card).then(
          () => toast(saved ? "Removed from saved." : "Saved. Find it in Collection → Saved."),
          (e) => toast(e instanceof ApiError ? e.message : "Couldn't save the card."),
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
        <Text style={styles.h3}>Tags</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>Friends see these on your profile</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {TAGS.map((t) => {
          const active = mark?.tags.includes(t.value) ?? false;
          return (
            <Pressable
              key={t.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => toggleTag(card, t.value).catch((e) => toast(e instanceof ApiError ? e.message : "Couldn't update tags."))}
              style={[styles.chip, { flexDirection: "row", alignItems: "center", gap: 6 }, active && { backgroundColor: colors.hero, borderColor: colors.hero }]}
            >
              <Ionicons name={t.icon} size={14} color={active ? colors.gold : colors.muted} />
              <Text style={[styles.chipText, active && { color: "#FFFFFF" }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
