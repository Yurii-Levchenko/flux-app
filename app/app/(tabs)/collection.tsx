// Collection: Cards / Slabs / Saved / Sealed. Слаби — грейдовані картки з портфеля; Saved — вішліст і теги.
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { SavedList } from "../../src/SavedList";
import { CardGrid, type Layout } from "../../src/cards";
import { savedTabLabel } from "../../src/catalog";
import { useCollection } from "../../src/collection";
import { t, tn } from "../../src/i18n";
import { portfolioTile } from "../../src/portfolioTiles";
import { comingSoon } from "../../src/toast";
import { Button, Card, Chip, EmptyState, ErrorBox, IconButton, LargeHeader, Loading, Pill, Segmented, colors, money, styles } from "../../src/ui";

type Kind = "cards" | "slabs" | "saved" | "sealed";

export default function Collection() {
  const { data, error, loading, refresh } = useCollection();
  const [kind, setKind] = useState<Kind>("cards");
  const [layout, setLayout] = useState<Layout>("3");

  const raw = data?.items.filter((i) => i.condition === "raw") ?? [];
  const slabs = data?.items.filter((i) => i.condition === "graded") ?? [];
  const shown = kind === "cards" ? raw : slabs;
  const qty = shown.reduce((n, i) => n + i.quantity, 0);

  return (
    <View style={styles.screen}>
      <LargeHeader
        title={t("Collection")}
        right={
          <>
            <IconButton icon="time-outline" label={t("Recently viewed")} onPress={() => router.push("/history")} />
            <IconButton icon="add" label={t("Add a card")} onPress={() => router.push("/search")} />
          </>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={refresh} tintColor={colors.navy} />}
      >
        <Segmented<Kind>
          value={kind}
          onChange={setKind}
          options={[
            { value: "cards", label: t("Cards") },
            { value: "slabs", label: t("Slabs") },
            { value: "saved", label: savedTabLabel() },
            { value: "sealed", label: t("Sealed") },
          ]}
        />
        {kind !== "saved" && kind !== "sealed" && (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Chip label={t("All")} active onPress={() => undefined} />
          <Chip label={t("＋ Binder")} onPress={() => comingSoon(t("Binders"))} />
          <View style={{ flex: 1 }} />
          {(kind === "cards" || kind === "slabs") && shown.length > 0 && (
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

        {kind === "saved" && <SavedList />}

        {error && kind !== "saved" && <ErrorBox message={error} onRetry={refresh} />}
        {!data && loading && <Loading label={t("Loading your collection…")} />}

        {data && (kind === "cards" || kind === "slabs") && shown.length > 0 && (
          <>
            <Card style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View>
                <Text style={styles.muted}>{kind === "cards" ? t("Cards value") : t("Slabs value")}</Text>
                <Text style={styles.big}>{money(shown.reduce((sum, i) => sum + (i.total_value ?? 0), 0), data.currency)}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Pill label={tn(qty, "{n} card", "{n} cards")} />
                {data.unpriced_items > 0 && <Text style={[styles.muted, { fontSize: 11 }]}>{t("{n} without price", { n: data.unpriced_items })}</Text>}
              </View>
            </Card>
            <CardGrid layout={layout} cards={shown.map(portfolioTile)} />
          </>
        )}

        {data && kind === "cards" && raw.length === 0 && (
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
    </View>
  );
}
