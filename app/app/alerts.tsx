// Alerts: цінові сповіщення. Поки порожній стан — функція в роботі.
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";

import { comingSoon } from "../src/toast";
import { Button, EmptyState, colors, styles } from "../src/ui";

export default function Alerts() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 4 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: colors.up }} />
        <Text style={[styles.sectionLabel, { marginTop: 0, marginLeft: 0 }]}>CHECKED WHEN PRICES UPDATE · DAILY</Text>
      </View>
      <EmptyState art="bell" title="No price alerts yet" text="Pick a card and a price. We'll tell you the moment the market gets there — with the sale that proves it.">
        <Button title="Set a price alert" icon="notifications" variant="gold" onPress={() => comingSoon("Price alerts")} />
        <Button title="Find a card" icon="search" variant="secondary" onPress={() => router.push("/search")} />
      </EmptyState>
    </ScrollView>
  );
}
