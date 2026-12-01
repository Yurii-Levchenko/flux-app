// Екран 2: ціна картки з джерелом, порада «грейдити чи ні», додати в колекцію.
import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, addToPortfolio, getGradeAdvice, getPrice } from "../../src/api";
import type { GradeAdvice, PriceResponse } from "../../src/types";
import { Button, ErrorBox, colors, money, shortDate, styles } from "../../src/ui";

// Поки ціни PSA 9/10 не підключені на бекенді, беремо їх від користувача (див. CONTRACT.md).
// Імовірності й вартість грейдингу — типові значення [гіпотеза], користувач може змінити ціни.
const P10 = 0.3;
const P9 = 0.5;
const GRADING_FEE = 25;

const VERDICT = {
  grade: { label: "Worth grading", color: colors.mint },
  borderline: { label: "Borderline", color: colors.warn },
  dont_grade: { label: "Not worth grading", color: colors.danger },
} as const;

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [price, setPrice] = useState<PriceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [psa9, setPsa9] = useState("");
  const [psa10, setPsa10] = useState("");
  const [advice, setAdvice] = useState<GradeAdvice | null>(null);
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adding, setAdding] = useState(false);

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

  const usd = price?.raw.find((p) => p.currency === "USD" && p.market !== null);
  const others = price?.raw.filter((p) => p !== usd && p.market !== null) ?? [];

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
      setAdvice(
        await getGradeAdvice({ raw_price: usd.market, psa9_price: p9, psa10_price: p10, p10: P10, p9: P9, grading_fee: GRADING_FEE }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not get a grading tip.");
    } finally {
      setAdviceBusy(false);
    }
  }

  async function add() {
    setAdding(true);
    try {
      await addToPortfolio(id);
      router.push("/portfolio");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add the card.");
    } finally {
      setAdding(false);
    }
  }

  if (!price && !error) {
    return (
      <View style={[styles.screen, { justifyContent: "center", alignItems: "center", gap: 8 }]}>
        <ActivityIndicator color={colors.mint} size="large" />
        <Text style={styles.muted}>Loading prices…</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: price?.name ?? "Card" }} />
      {error && <ErrorBox message={error} onRetry={price ? undefined : load} />}

      {price && (
        <>
          <View style={[styles.card, { flexDirection: "row", gap: 14 }]}>
            {price.image && <Image source={{ uri: price.image }} style={{ width: 110, height: 153, borderRadius: 6 }} contentFit="cover" />}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.h2}>{price.name}</Text>
              {price.set_name && <Text style={styles.muted}>{price.set_name}</Text>}
              <Text style={[styles.muted, { marginTop: 8 }]}>Market price (raw)</Text>
              <Text style={styles.big}>{money(usd?.market)}</Text>
              {usd && (
                <Text style={styles.muted}>
                  {usd.source}
                  {usd.updated ? ` · ${shortDate(usd.updated)}` : ""}
                </Text>
              )}
            </View>
          </View>

          {(usd || others.length > 0) && (
            <View style={styles.card}>
              <Text style={styles.h2}>Prices by source</Text>
              {[usd, ...others].filter(Boolean).map((p) => (
                <View key={`${p!.source}-${p!.variant}`} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={styles.body}>{p!.source.replace(" (via TCGdex)", "")}</Text>
                  <Text style={styles.body}>
                    {money(p!.low, p!.currency)} – <Text style={{ fontWeight: "700" }}>{money(p!.market, p!.currency)}</Text>
                  </Text>
                </View>
              ))}
              <Text style={styles.muted}>low – market</Text>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.h2}>Should I grade it?</Text>
            <Text style={styles.muted}>
              Enter recent PSA 9 and PSA 10 sale prices. We assume a ${GRADING_FEE} fee and typical odds: PSA 10 — {P10 * 100}%, PSA 9 — {P9 * 100}%.
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {/* minWidth: 0 — у вебі поле має природну ширину і без цього вилазить за край картки */}
              <TextInput style={[styles.input, { flex: 1, minWidth: 0 }]} placeholderTextColor={colors.muted} placeholder="PSA 9, $" keyboardType="decimal-pad" value={psa9} onChangeText={setPsa9} />
              <TextInput style={[styles.input, { flex: 1, minWidth: 0 }]} placeholderTextColor={colors.muted} placeholder="PSA 10, $" keyboardType="decimal-pad" value={psa10} onChangeText={setPsa10} />
            </View>
            <Button title="Check" variant="secondary" onPress={checkGrading} loading={adviceBusy} disabled={!usd?.market} />
            {advice && (
              <View style={{ gap: 4, marginTop: 4 }}>
                <Text style={{ fontSize: 20, fontWeight: "800", color: VERDICT[advice.recommendation].color }}>
                  {VERDICT[advice.recommendation].label}
                </Text>
                <Text style={styles.body}>
                  Expected profit {money(advice.expected_profit)} · ROI {Math.round(advice.roi * 100)}%
                </Text>
              </View>
            )}
          </View>

          <Button title="Add to my collection" onPress={add} loading={adding} />
          {/* price.notes — службові примітки бекенду (українською, для розробників), користувачу не показуємо. */}
        </>
      )}
    </ScrollView>
  );
}
