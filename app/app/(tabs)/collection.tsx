// Collection: Cards / Slabs / Saved / Sealed. Слаби — грейдовані картки з портфеля; Saved — вішліст і теги.
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";

import { SavedList } from "../../src/SavedList";
import { CardGrid, type Layout } from "../../src/cards";
import { useCollection } from "../../src/collection";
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

  return (
    <View style={styles.screen}>
      <LargeHeader
        title="Collection"
        right={
          <>
            <IconButton icon="time-outline" label="Recently viewed" onPress={() => router.push("/history")} />
            <IconButton icon="add" label="Add a card" onPress={() => router.push("/search")} />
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
            { value: "cards", label: "Cards" },
            { value: "slabs", label: "Slabs" },
            { value: "saved", label: "Saved" },
            { value: "sealed", label: "Sealed" },
          ]}
        />
        {kind !== "saved" && kind !== "sealed" && (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Chip label="All" active onPress={() => undefined} />
          <Chip label="＋ Binder" onPress={() => comingSoon("Binders")} />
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
        {!data && loading && <Loading label="Loading your collection…" />}

        {data && (kind === "cards" || kind === "slabs") && shown.length > 0 && (
          <>
            <Card style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View>
                <Text style={styles.muted}>{kind === "cards" ? "Cards value" : "Slabs value"}</Text>
                <Text style={styles.big}>{money(shown.reduce((sum, i) => sum + (i.total_value ?? 0), 0), data.currency)}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Pill label={plural(shown.reduce((n, i) => n + i.quantity, 0), "card")} />
                {data.unpriced_items > 0 && <Text style={[styles.muted, { fontSize: 11 }]}>{data.unpriced_items} without price</Text>}
              </View>
            </Card>
            <CardGrid layout={layout} cards={shown.map(portfolioTile)} />
          </>
        )}

        {data && kind === "cards" && raw.length === 0 && (
          <EmptyState art="cards" title="No cards yet" text="Scan a card or find it in search — it lands here with its price.">
            <Button title="Scan cards" icon="scan" variant="gold" onPress={() => router.push("/scan")} />
            <Button title="Search & add" icon="search" variant="secondary" onPress={() => router.push("/search")} />
          </EmptyState>
        )}
        {data && kind === "slabs" && slabs.length === 0 && (
          <EmptyState art="slab" title="No slabs yet" text="Graded a card? Open it and choose “Add as slab” with its grade.">
            <Button title="Add a slab" icon="ribbon-outline" variant="primary" onPress={() => router.push("/search")} />
          </EmptyState>
        )}
        {kind === "sealed" && (
          <EmptyState art="sealed" title="No sealed yet" text="Booster boxes, ETBs and blisters — track sealed products next to your cards.">
            <Button title="Add sealed" icon="cube-outline" onPress={() => comingSoon("Sealed products")} />
          </EmptyState>
        )}
      </ScrollView>
    </View>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
