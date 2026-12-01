// Екран 3: колекція і її загальна вартість.
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, getPortfolio, removeFromPortfolio } from "../src/api";
import type { PortfolioItem, PortfolioResponse } from "../src/types";
import { Button, ErrorBox, colors, money, styles } from "../src/ui";

function confirmRemove(name: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(window.confirm(`Remove ${name} from your collection?`));
  return new Promise((resolve) =>
    Alert.alert("Remove card", `Remove ${name} from your collection?`, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Remove", style: "destructive", onPress: () => resolve(true) },
    ]),
  );
}

export default function PortfolioScreen() {
  const [data, setData] = useState<PortfolioResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getPortfolio());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load your collection.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Оновлюємо щоразу, коли екран стає активним (напр. після додавання картки).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function remove(item: PortfolioItem) {
    if (!(await confirmRemove(item.name))) return;
    try {
      await removeFromPortfolio(item.id);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not remove the card.");
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.mint} />}
    >
      <View style={[styles.card, { backgroundColor: colors.mintSoft, borderColor: colors.mintSoft }]}>
        <Text style={styles.muted}>Collection value</Text>
        <Text style={styles.big}>{data ? money(data.total_value) : "—"}</Text>
        {data && (
          <Text style={styles.muted}>
            {data.cards_count} {data.cards_count === 1 ? "card" : "cards"}
            {data.unpriced_items ? ` · ${data.unpriced_items} without a price` : ""}
          </Text>
        )}
      </View>

      {error && <ErrorBox message={error} onRetry={load} />}

      {data && data.items.length === 0 && (
        <View style={[styles.card, { alignItems: "center", gap: 10 }]}>
          <Text style={styles.body}>Your binder is empty.</Text>
          <Button title="Scan your first card" onPress={() => router.push("/")} style={{ alignSelf: "stretch" }} />
        </View>
      )}

      {data?.items.map((item) => (
        <View key={item.id} style={[styles.card, { flexDirection: "row", gap: 12, alignItems: "center" }]}>
          {item.image && <Image source={{ uri: item.image }} style={{ width: 52, height: 72, borderRadius: 4 }} contentFit="cover" />}
          <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: "/card/[id]", params: { id: item.card_id } })}>
            <Text style={styles.body}>
              {item.name}
              {item.quantity > 1 ? ` ×${item.quantity}` : ""}
            </Text>
            <Text style={styles.muted}>{item.set_name}</Text>
            <Text style={[styles.body, { fontWeight: "700", marginTop: 2 }]}>{money(item.total_value)}</Text>
          </Pressable>
          <Pressable onPress={() => remove(item)} hitSlop={10} accessibilityLabel={`Remove ${item.name}`}>
            <Text style={{ color: colors.danger, fontSize: 13 }}>Remove</Text>
          </Pressable>
        </View>
      ))}

      {data?.notes.map((n) => (
        <Text key={n} style={styles.muted}>
          {n}
        </Text>
      ))}
    </ScrollView>
  );
}
