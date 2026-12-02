// Налаштування: Pro, акаунт, вигляд (тема), ціни (валюта), сповіщення, загальне, підтримка, юридичне.
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router } from "expo-router";
import { Pressable, ScrollView, Share, Text, View } from "react-native";

import { Logo } from "../src/brand";
import { setPref, usePrefs, type ThemePref } from "../src/prefs";
import { rememberRoute } from "../src/themeRoute";
import { useSession } from "../src/supabase";
import { comingSoon } from "../src/toast";
import { ListGroup, ListRow, Pill, SectionLabel, Segmented, colors, fonts, styles } from "../src/ui";

const WEB_URL = "https://mintbinder-web.onrender.com";

const TINT = {
  blue: "#4A7FE0",
  green: "#2F9E6E",
  purple: "#8E6CE0",
  teal: "#2E9FB0",
  orange: "#E8913A",
  red: "#E0584A",
  pink: "#E05A8E",
  yellow: "#E8B530",
  gray: "#8A94A6",
  navy: "#1B4284",
};

function setTheme(theme: ThemePref) {
  rememberRoute("/settings");
  setPref("theme", theme);
}

export default function Settings() {
  const prefs = usePrefs();
  const session = useSession();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.push("/pro")} style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="diamond" size={20} color={colors.gold} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.h3}>Mintbinder Pro</Text>
          <Text style={styles.muted}>Unlimited scans, price history</Text>
        </View>
        <View style={{ backgroundColor: colors.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ fontFamily: fonts.extrabold, color: "#122F5F" }}>Try Pro</Text>
        </View>
      </Pressable>

      <SectionLabel>Account</SectionLabel>
      <ListGroup>
        <ListRow
          icon="person"
          tint={TINT.navy}
          label={session ? session.user.email ?? "Account" : "Guest"}
          value={session ? undefined : "Sign up"}
          onPress={() => router.push("/profile")}
        />
        <ListRow icon="people" tint={TINT.teal} label="Friends" onPress={() => router.push("/friends")} />
        <ListRow icon="bookmark" tint={TINT.yellow} label="Saved cards" onPress={() => router.push("/saved")} />
        <ListRow icon="time-outline" tint={TINT.gray} label="Recently viewed" onPress={() => router.push("/history")} last />
      </ListGroup>

      <SectionLabel>Appearance</SectionLabel>
      <View style={[styles.card, { gap: 10 }]}>
        <Text style={styles.muted}>Theme</Text>
        <Segmented<ThemePref>
          value={prefs.theme}
          onChange={setTheme}
          options={[
            { value: "system", label: "System", icon: "phone-portrait-outline" },
            { value: "light", label: "Light", icon: "sunny-outline" },
            { value: "dark", label: "Dark", icon: "moon-outline" },
          ]}
        />
      </View>

      <SectionLabel>Prices</SectionLabel>
      <ListGroup>
        <ListRow
          icon="globe-outline"
          tint={TINT.blue}
          label="Region"
          value={prefs.currency === "USD" ? "United States" : "Europe"}
          onPress={() => setPref("currency", prefs.currency === "USD" ? "EUR" : "USD")}
        />
        <ListRow
          icon="cash-outline"
          tint={TINT.green}
          label="Currency"
          value={prefs.currency === "USD" ? "$ USD · TCGplayer" : "€ EUR · Cardmarket"}
          onPress={() => setPref("currency", prefs.currency === "USD" ? "EUR" : "USD")}
        />
        <ListRow icon="language-outline" tint={TINT.purple} label="Card languages" value="EN · JP" onPress={() => router.push("/sets")} />
        <ListRow icon="chatbubble-ellipses-outline" tint={TINT.teal} label="App language" value="English" />
        <ListRow icon="sync-outline" tint={TINT.orange} label="Card data" value="Updated daily" last />
      </ListGroup>

      <SectionLabel>Notifications</SectionLabel>
      <ListGroup>
        <ListRow icon="sunny-outline" tint={TINT.yellow} label="Daily summary" toggle={prefs.dailySummary} onToggle={(v) => setPref("dailySummary", v)} />
        <ListRow icon="locate-outline" tint={TINT.red} label="Target reached" toggle={prefs.targetReached} onToggle={(v) => setPref("targetReached", v)} />
        <ListRow icon="notifications-outline" tint={TINT.pink} label="Price alerts" toggle={prefs.priceAlerts} onToggle={(v) => setPref("priceAlerts", v)} />
        <ListRow icon="volume-high-outline" tint={TINT.blue} label="Sounds" toggle={prefs.sounds} onToggle={(v) => setPref("sounds", v)} last />
      </ListGroup>

      <SectionLabel>General</SectionLabel>
      <ListGroup>
        <ListRow icon="help-buoy-outline" tint={TINT.navy} label="How to use Mintbinder" onPress={() => router.push("/onboarding")} />
        <ListRow icon="refresh-outline" tint={TINT.green} label="Restore Purchases" onPress={() => comingSoon("Purchases")} />
        <ListRow icon="star-outline" tint={TINT.yellow} label="Rate App" onPress={() => comingSoon("App Store rating")} external />
        <ListRow
          icon="share-outline"
          tint={TINT.blue}
          label="Share App"
          onPress={() => Share.share({ message: `Know the value of your Pokémon cards — Mintbinder: ${WEB_URL}` }).catch(() => undefined)}
          last
        />
      </ListGroup>

      <SectionLabel>Support</SectionLabel>
      <ListGroup>
        <ListRow icon="bug-outline" tint={TINT.red} label="Report a Bug" onPress={() => comingSoon("In-app bug reports")} />
        <ListRow icon="bulb-outline" tint={TINT.yellow} label="Request a Feature" onPress={() => comingSoon("Feature requests")} />
        <ListRow icon="mail-outline" tint={TINT.blue} label="Contact Us" onPress={() => comingSoon("Support chat")} last />
      </ListGroup>

      <SectionLabel>Legal</SectionLabel>
      <ListGroup>
        <ListRow icon="hand-left-outline" tint={TINT.purple} label="Privacy Policy" onPress={() => router.push("/privacy")} />
        <ListRow icon="document-text-outline" tint={TINT.gray} label="Terms of Use" onPress={() => router.push("/terms")} last />
      </ListGroup>

      <View style={{ alignItems: "center", gap: 6, marginTop: 18 }}>
        <Logo size={26} />
        <Text style={[styles.muted, { letterSpacing: 2, fontSize: 11 }]}>VERSION {Constants.expoConfig?.version ?? "0.1.0"}</Text>
        <Pill label="Scan · Trade · Track · Connect" tone="muted" />
      </View>
    </ScrollView>
  );
}
