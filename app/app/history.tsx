// Нещодавно переглянуті картки, згруповані за днями (як в інтернет-магазинах).
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { CardGrid } from "../src/cards";
import { clearHistory, useHistory, viewedTile, type Viewed } from "../src/history";
import { locale, t } from "../src/i18n";
import { Button, EmptyState, styles } from "../src/ui";

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t("Today");
  if (d.toDateString() === yesterday.toDateString()) return t("Yesterday");
  return d.toLocaleDateString(locale(), { weekday: "long", month: "short", day: "numeric" });
}

export default function History() {
  const items = useHistory();
  const groups = new Map<string, Viewed[]>();
  items.forEach((v) => {
    const key = dayLabel(v.viewedAt);
    groups.set(key, [...(groups.get(key) ?? []), v]);
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {items.length === 0 ? (
        <EmptyState art="search" title={t("Nothing viewed yet")} text={t("Cards you open show up here, so you can get back to them in one tap.")}>
          <Button title={t("Browse cards")} icon="search" variant="secondary" onPress={() => router.push("/search")} />
        </EmptyState>
      ) : (
        <>
          {[...groups.entries()].map(([day, list]) => (
            <View key={day} style={{ gap: 10 }}>
              <Text style={styles.h3}>{day}</Text>
              <CardGrid layout="3" cards={list.map(viewedTile)} />
            </View>
          ))}
          <Button title={t("Clear history")} icon="trash-outline" variant="danger" onPress={() => clearHistory()} />
          <Text style={[styles.muted, { textAlign: "center", fontSize: 12 }]}>{t("History is stored only on this device.")}</Text>
        </>
      )}
    </ScrollView>
  );
}
