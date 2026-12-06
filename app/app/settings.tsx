// Налаштування: Pro, акаунт, вигляд (тема), ціни (валюта), сповіщення, загальне, підтримка, юридичне.
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, Share, Text, View, type ScrollViewInstance } from "react-native";

import { Logo } from "../src/brand";
import { refreshCollection, useCollection } from "../src/collection";
import { MAX_IMPORT, importRows, parseImport, pickImportFile, saveExport, type Format } from "../src/collectionIO";
import { getPortfolio } from "../src/api";
import { t, tn, type LangPref } from "../src/i18n";
import { planSummary } from "../src/plans";
import { setPref, usePrefs, type ThemePref } from "../src/prefs";
import { rememberRoute } from "../src/themeRoute";
import { useSession } from "../src/supabase";
import { SHOW_SOON, comingSoon, toast } from "../src/toast";
import {
  ListGroup,
  ListRow,
  SectionLabel,
  Segmented,
  colors,
  fonts,
  styles,
} from "../src/ui";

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

/** Експорт колекції в CSV / JSON і імпорт з такого ж файлу (працює й без акаунта — колекція пристрою). */
function CollectionData() {
  const { data } = useCollection();
  const [busy, setBusy] = useState<Format | "import" | null>(null);

  async function exportAs(format: Format) {
    if (busy) return;
    setBusy(format);
    try {
      const items = data?.items ?? (await getPortfolio()).items;
      if (!items.length) return toast(t("Your collection is empty — nothing to export yet."));
      if (!(await saveExport(items, format, t("Export your collection")))) toast(t("Sharing isn't available on this device."));
    } catch {
      toast(t("Couldn't export the collection. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  }

  async function importFile() {
    if (busy) return;
    // «Імпортуємо…» — лише після вибору файлу: закритий чи завислий системний вибір не блокує рядок.
    let text: string | null;
    try {
      text = await pickImportFile();
    } catch {
      return toast(t("Couldn't import the file. Try again in a moment."));
    }
    if (text == null) return;
    setBusy("import");
    try {
      let parsed: ReturnType<typeof parseImport>;
      try {
        parsed = parseImport(text);
      } catch {
        return toast(t("This file isn't a Mintbinder CSV or JSON export."));
      }
      if (!parsed.rows.length) return toast(t("No cards found in this file."));
      if (parsed.rows.length > MAX_IMPORT) return toast(t("Up to {n} cards per import. Split the file and try again.", { n: MAX_IMPORT }));
      toast(tn(parsed.rows.length, "Importing {n} card…", "Importing {n} cards…"));
      const existing = data?.items ?? (await getPortfolio()).items;
      const r = await importRows(parsed.rows, existing, parsed.invalid);
      await refreshCollection();
      const parts = [r.added ? tn(r.added, "Added {n} card", "Added {n} cards") : t("Nothing new to add")];
      if (r.skipped) parts.push(tn(r.skipped, "{n} was already in your collection", "{n} were already in your collection"));
      if (r.failed + r.invalid) parts.push(tn(r.failed + r.invalid, "{n} wasn't recognized", "{n} weren't recognized"));
      toast(parts.join(". ") + ".");
    } catch {
      toast(t("Couldn't import the file. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SectionLabel>{t("Collection data")}</SectionLabel>
      <ListGroup>
        <ListRow
          icon="document-text-outline"
          tint={TINT.green}
          label={t("Export as CSV")}
          value={busy === "csv" ? t("Preparing…") : t("Excel, Sheets")}
          onPress={() => exportAs("csv")}
        />
        <ListRow
          icon="code-slash-outline"
          tint={TINT.blue}
          label={t("Export as JSON")}
          value={busy === "json" ? t("Preparing…") : undefined}
          onPress={() => exportAs("json")}
        />
        <ListRow
          icon="cloud-upload-outline"
          tint={TINT.purple}
          label={t("Import from CSV or JSON")}
          value={busy === "import" ? t("Importing…") : undefined}
          onPress={importFile}
          last
        />
      </ListGroup>
    </>
  );
}

// Зміна теми чи мови перемонтовує все дерево, і новий екран налаштувань відкрився б згори.
// Тому пам'ятаємо, де людина була, і після перемонтування повертаємо її на те саме місце.
let scrollY = 0;
let restoreY: number | null = null;

function keepPlace() {
  rememberRoute("/settings");
  restoreY = scrollY;
}

function setTheme(theme: ThemePref) {
  keepPlace();
  setPref("theme", theme);
}

function setLanguage(language: LangPref) {
  keepPlace();
  setPref("language", language);
}

export default function Settings() {
  const prefs = usePrefs();
  const session = useSession();
  const plan = planSummary(prefs.plan, t("Plans"));
  const scroll = useRef<ScrollViewInstance>(null);
  // contentOffset ставить позицію одразу на iOS (без стрибка), scrollTo після розмітки — для вебу й Android.
  const [initialY] = useState(() => restoreY ?? 0);

  return (
    <ScrollView
      ref={scroll}
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentOffset={{ x: 0, y: initialY }}
      scrollEventThrottle={32}
      onScroll={(e) => {
        scrollY = e.nativeEvent.contentOffset.y;
      }}
      onContentSizeChange={() => {
        if (restoreY === null) return;
        scroll.current?.scrollTo({ y: restoreY, animated: false });
        restoreY = null;
      }}
    >
      <Pressable
        onPress={() => router.push("/pro")}
        style={[
          styles.card,
          { flexDirection: "row", alignItems: "center", gap: 12 },
        ]}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            backgroundColor: colors.hero,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="diamond" size={20} color={colors.gold} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.h3}>{plan.title}</Text>
          <Text style={styles.muted}>{plan.text}</Text>
        </View>
        <View
          style={{
            backgroundColor: plan.cta ? colors.gold : colors.surfaceAlt,
            borderRadius: 999,
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text
            numberOfLines={1}
            style={{ fontFamily: fonts.extrabold, color: plan.cta ? "#122F5F" : colors.text }}
          >
            {plan.cta ?? t("Active")}
          </Text>
        </View>
      </Pressable>

      <SectionLabel>{t("Account")}</SectionLabel>
      <ListGroup>
        <ListRow
          icon="person"
          tint={TINT.navy}
          label={session ? (session.user.email ?? t("Account")) : t("Guest")}
          value={session ? undefined : t("Sign up")}
          onPress={() => router.push("/profile")}
        />
        <ListRow
          icon="people"
          tint={TINT.teal}
          label={t("Friends")}
          onPress={() => router.push("/friends")}
        />
        <ListRow
          icon="bookmark"
          tint={TINT.yellow}
          label={t("Saved cards")}
          onPress={() => router.push("/saved")}
        />
        <ListRow
          icon="time-outline"
          tint={TINT.gray}
          label={t("Recently viewed")}
          onPress={() => router.push("/history")}
          last
        />
      </ListGroup>

      <CollectionData />

      <SectionLabel>{t("Appearance")}</SectionLabel>
      <View style={[styles.card, { gap: 10 }]}>
        <Text style={styles.muted}>{t("Theme")}</Text>
        <Segmented<ThemePref>
          value={prefs.theme}
          onChange={setTheme}
          options={[
            {
              value: "system",
              label: t("System"),
              icon: "phone-portrait-outline",
            },
            { value: "light", label: t("Light"), icon: "sunny-outline" },
            { value: "dark", label: t("Dark"), icon: "moon-outline" },
          ]}
        />
      </View>

      <View style={[styles.card, { gap: 10 }]}>
        <Text style={styles.muted}>{t("App language")}</Text>
        <Segmented<LangPref>
          value={prefs.language}
          onChange={setLanguage}
          options={[
            {
              value: "system",
              label: t("System"),
              icon: "phone-portrait-outline",
            },
            { value: "en", label: "English" },
            { value: "uk", label: "Українська" },
          ]}
        />
      </View>

      <SectionLabel>{t("Prices")}</SectionLabel>
      <ListGroup>
        <ListRow
          icon="cash-outline"
          tint={TINT.green}
          label={t("Currency")}
          value={
            prefs.currency === "USD" ? "$ USD" : "€ EUR"
          }
          onPress={() =>
            setPref("currency", prefs.currency === "USD" ? "EUR" : "USD")
          }
        />
        <ListRow
          icon="language-outline"
          tint={TINT.purple}
          label={t("Card languages")}
          value="EN, JP"
          onPress={() => router.push("/sets")}
        />
        <ListRow
          icon="sync-outline"
          tint={TINT.orange}
          label={t("Card data")}
          value={t("Updated daily")}
          last
        />
      </ListGroup>

      {/* Сповіщення, оцінка, підтримка й відновлення покупок ще не працюють — ховаємо до захисту (SHOW_SOON). */}
      {SHOW_SOON && <SectionLabel>{t("Notifications")}</SectionLabel>}
      {SHOW_SOON && (
        <ListGroup>
          <ListRow
            icon="sunny-outline"
            tint={TINT.yellow}
            label={t("Daily summary")}
            toggle={prefs.dailySummary}
            onToggle={(v) => setPref("dailySummary", v)}
          />
          <ListRow
            icon="locate-outline"
            tint={TINT.red}
            label={t("Target reached")}
            toggle={prefs.targetReached}
            onToggle={(v) => setPref("targetReached", v)}
          />
          <ListRow
            icon="notifications-outline"
            tint={TINT.pink}
            label={t("Price alerts")}
            toggle={prefs.priceAlerts}
            onToggle={(v) => setPref("priceAlerts", v)}
          />
          <ListRow
            icon="volume-high-outline"
            tint={TINT.blue}
            label={t("Sounds")}
            toggle={prefs.sounds}
            onToggle={(v) => setPref("sounds", v)}
            last
          />
        </ListGroup>
      )}

      <SectionLabel>{t("General")}</SectionLabel>
      <ListGroup>
        <ListRow
          icon="help-buoy-outline"
          tint={TINT.navy}
          label={t("How to use Mintbinder")}
          onPress={() => router.push("/onboarding")}
        />
        {SHOW_SOON && (
          <ListRow
            icon="refresh-outline"
            tint={TINT.green}
            label={t("Restore Purchases")}
            onPress={() => comingSoon(t("Purchases"))}
          />
        )}
        {SHOW_SOON && (
          <ListRow
            icon="star-outline"
            tint={TINT.yellow}
            label={t("Rate App")}
            onPress={() => comingSoon(t("App Store rating"))}
            external
          />
        )}
        <ListRow
          icon="share-outline"
          tint={TINT.blue}
          label={t("Share App")}
          onPress={() =>
            Share.share({
              message: t(
                "Know the value of your Pokémon cards — Mintbinder: {url}",
                { url: WEB_URL },
              ),
            }).catch(() => undefined)
          }
          last
        />
      </ListGroup>

      {SHOW_SOON && <SectionLabel>{t("Support")}</SectionLabel>}
      {SHOW_SOON && (
        <ListGroup>
          <ListRow
            icon="bug-outline"
            tint={TINT.red}
            label={t("Report a Bug")}
            onPress={() => comingSoon(t("In-app bug reports"))}
          />
          <ListRow
            icon="bulb-outline"
            tint={TINT.yellow}
            label={t("Request a Feature")}
            onPress={() => comingSoon(t("Feature requests"))}
          />
          <ListRow
            icon="mail-outline"
            tint={TINT.blue}
            label={t("Contact Us")}
            onPress={() => comingSoon(t("Support chat"))}
            last
          />
        </ListGroup>
      )}

      <SectionLabel>{t("Legal")}</SectionLabel>
      <ListGroup>
        <ListRow
          icon="hand-left-outline"
          tint={TINT.purple}
          label={t("Privacy Policy")}
          onPress={() => router.push("/privacy")}
        />
        <ListRow
          icon="document-text-outline"
          tint={TINT.gray}
          label={t("Terms of Use")}
          onPress={() => router.push("/terms")}
          last
        />
      </ListGroup>

      <View style={{ alignItems: "center", gap: 6, marginTop: 18 }}>
        <Logo size={26} />
        <Text style={[styles.muted, { letterSpacing: 2, fontSize: 11 }]}>
          {t("VERSION {version}", {
            version: Constants.expoConfig?.version ?? "0.1.0",
          })}
        </Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{t("Know the value. Seize the moment.")}</Text>
      </View>
    </ScrollView>
  );
}
