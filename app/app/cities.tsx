// Усі міста з івентами, згруповані за регіонами (як список міст у Luma).
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { listCities } from "../src/api";
import { cityName, cityRegion, cityTint } from "../src/events";
import { locale, t, tk, tn } from "../src/i18n";
import type { CityCount } from "../src/types";
import { EmptyState, ErrorBox, Loading, colors, fonts, styles } from "../src/ui";

const ORDER = [tk("Europe"), tk("North America"), tk("Asia & Pacific"), tk("Other")];

export default function Cities() {
  const [cities, setCities] = useState<CityCount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listCities().then(setCities, () => setError(t("Couldn't load cities.")));
  }, []);
  useFocusEffect(load);

  const groups = ORDER.map((region) => ({
    region,
    // Сортуємо за назвою, яку бачить людина (українською — за абеткою перекладених назв).
    items: (cities ?? []).filter((c) => cityRegion(c.city) === region).sort((a, b) => cityName(a.city).localeCompare(cityName(b.city), locale())),
  })).filter((g) => g.items.length > 0);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t("Trade nights, tournaments and card shows in cities around the world.")}</Text>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!cities && !error && <Loading />}
      {cities && cities.length === 0 && <EmptyState art="search" title={t("No cities yet")} text={t("Events will appear here as collectors create them.")} />}
      {groups.map((g) => (
        <View key={g.region} style={{ gap: 2 }}>
          <Text style={[styles.muted, { fontSize: 13, fontFamily: fonts.semibold, marginBottom: 4 }]}>{t(g.region)}</Text>
          {g.items.map((c) => (
            <Pressable
              key={c.city}
              onPress={() => router.push(`/city/${encodeURIComponent(c.city)}`)}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 9 }, pressed && { opacity: 0.6 }]}
            >
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: cityTint(c.city), alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="business" size={18} color="#FFFFFF" />
              </View>
              <Text style={[styles.body, { flex: 1, fontFamily: fonts.bold, fontSize: 17 }]}>{cityName(c.city)}</Text>
              <Text style={{ color: colors.muted, fontFamily: fonts.semibold, fontSize: 15 }}>{tn(c.count, "{n} Event", "{n} Events")}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
