// Home: вартість колекції, свіжі картки, нещодавно переглянуті, швидкі дії, Events / Atlas / Alerts / Pro.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { warmUp } from "../../src/api";
import { Logo, SLOGAN } from "../../src/brand";
import { CardGrid } from "../../src/cards";
import { useUnreadChats } from "../../src/chats";
import { useCollection } from "../../src/collection";
import { openCollectionAll } from "../../src/collectionView";
import { useHistory, viewedTile } from "../../src/history";
import { useMoney } from "../../src/currency";
import { t, tn } from "../../src/i18n";
import { planSummary } from "../../src/plans";
import { portfolioTile } from "../../src/portfolioTiles";
import { usePrefs } from "../../src/prefs";
import { SHOW_SOON, comingSoon } from "../../src/toast";
import { Button, Card, EmptyState, IconButton, LargeHeader, Pill, SectionHeader, colors, fonts, styles, type IconName } from "../../src/ui";

export default function Home() {
  const fmt = useMoney();
  const { data, error } = useCollection();
  const items = data?.items ?? [];
  const viewed = useHistory();
  const cardsCount = data?.cards_count ?? 0;
  const unreadChats = useUnreadChats();
  const plan = planSummary(usePrefs().plan, t("Try Basic"));
  useEffect(warmUp, []); // будимо сервер, поки людина роздивляється головний екран

  return (
    <View style={styles.screen}>
      <LargeHeader
        title=""
        left={<Logo />}
        right={
          <>
            <IconButton icon="search" label={t("Search cards")} onPress={() => router.push("/search")} />
            <IconButton icon="chatbubbles-outline" label={t("Chats")} badge={unreadChats > 0} onPress={() => router.push("/chats")} />
            {SHOW_SOON && <IconButton icon="notifications-outline" label={t("Price alerts")} onPress={() => router.push("/alerts")} />}
            <IconButton icon="settings-outline" label={t("Settings")} onPress={() => router.push("/settings")} />
          </>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        {items.length === 0 ? (
          <EmptyState art="cards" title={t("Your collection starts here")} text={t("Snap a card — we'll find it, price it and tell you if it's worth grading.")}>
            <Button title={t("Scan your first card")} icon="scan" variant="gold" onPress={() => router.push("/scan")} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button title={t("Search & add")} icon="search" variant="secondary" onPress={() => router.push("/search")} style={{ flex: 1 }} small />
              {SHOW_SOON && <Button title={t("Add sealed")} icon="cube-outline" variant="secondary" onPress={() => comingSoon(t("Sealed products"))} style={{ flex: 1 }} small />}
            </View>
          </EmptyState>
        ) : (
          <>
            <Pressable onPress={openCollectionAll} style={[styles.card, { backgroundColor: colors.hero, padding: 20 }]}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: colors.cream, fontFamily: fonts.bold, fontSize: 13 }}>{t("Collection value")}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.cream} />
              </View>
              <Text style={[styles.big, { color: "#FFFFFF", fontSize: 38 }]}>{fmt(data?.total_value, data?.currency)}</Text>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Text style={{ color: colors.steel, fontFamily: fonts.semibold }}>
                  {tn(cardsCount, "{n} card", "{n} cards")}
                </Text>
                {data?.pnl !== null && data?.pnl !== undefined && (
                  <Pill label={`${data.pnl >= 0 ? "▲" : "▼"} ${fmt(Math.abs(data.pnl), data.currency)}`} tone={data.pnl >= 0 ? "up" : "down"} />
                )}
              </View>
            </Pressable>

            <SectionHeader title={t("Fresh Catch")} onSeeAll={openCollectionAll} />
            <CardGrid
              layout="3"
              cards={items.slice(0, 6).map(portfolioTile)}
            />
          </>
        )}
        {error && <Text style={[styles.muted, { textAlign: "center" }]}>{error}</Text>}

        {viewed.length > 0 && (
          <>
            <SectionHeader title={t("Recently viewed")} onSeeAll={() => router.push("/history")} />
            <CardGrid layout="3" cards={viewed.slice(0, 3).map(viewedTile)} />
          </>
        )}

        <Text style={[styles.h2, { marginTop: 8 }]}>{t("Explore")}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push("/events")} style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.85 }]}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="calendar" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{t("Events near you")}</Text>
            <Text style={styles.muted}>{t("Trade nights, tournaments, card shows")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
        {SHOW_SOON ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Tile icon="planet-outline" tint={colors.blue} title={t("Atlas")} text={t("Pokémon, trainers, artists")} onPress={() => router.push("/atlas")} />
            <Tile icon="notifications-outline" tint={colors.goldDark} title={t("Alerts")} text={t("Get pinged on price moves")} onPress={() => router.push("/alerts")} />
          </View>
        ) : (
          // Без Alerts одна плитка на всю ширину виглядає порожньою — показуємо Atlas рядком, як Events.
          <Pressable accessibilityRole="button" onPress={() => router.push("/atlas")} style={({ pressed }) => [styles.card, { flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { opacity: 0.85 }]}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.blue, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="planet-outline" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.h3}>{t("Atlas")}</Text>
              <Text style={styles.muted}>{t("Pokémon, trainers, artists")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.faint} />
          </Pressable>
        )}

        <Pressable accessibilityRole="button" onPress={() => router.push("/pro")} style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.creamSoft }]}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="diamond" size={20} color={colors.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{plan.title}</Text>
            <Text style={styles.muted}>{plan.text}</Text>
          </View>
          <Pill label={plan.cta ?? t("Active")} tone={plan.cta ? "gold" : "up"} />
        </Pressable>

        <Text style={[styles.muted, { textAlign: "center", marginTop: 12, color: colors.faint }]}>{t(SLOGAN)}</Text>
      </ScrollView>
    </View>
  );
}

function Tile({ icon, tint, title, text, onPress }: { icon: IconName; tint: string; title: string; text: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, { flex: 1, gap: 8 }, pressed && { opacity: 0.85 }]}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={19} color="#FFFFFF" />
      </View>
      <Text style={styles.h3}>{title}</Text>
      <Text style={styles.muted}>{text}</Text>
    </Pressable>
  );
}
