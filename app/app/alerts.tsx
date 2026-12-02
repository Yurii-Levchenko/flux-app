// Alerts: цінові сповіщення. Поки порожній стан — функція в роботі.
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { t } from "../src/i18n";
import { comingSoon } from "../src/toast";
import { Button, EmptyState, colors, styles } from "../src/ui";

export default function Alerts() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 4 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: colors.up }} />
        <Text style={[styles.sectionLabel, { marginTop: 0, marginLeft: 0 }]}>{t("CHECKED WHEN PRICES UPDATE · DAILY")}</Text>
      </View>
      <EmptyState
        art="bell"
        title={t("No price alerts yet")}
        text={t("Pick a card and a price. We'll tell you the moment the market gets there — with the sale that proves it.")}
      >
        <Button title={t("Set a price alert")} icon="notifications" variant="gold" onPress={() => comingSoon(t("Price alerts"))} />
        <Button title={t("Find a card")} icon="search" variant="secondary" onPress={() => router.push("/search")} />
      </EmptyState>
    </ScrollView>
  );
}
