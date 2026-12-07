// Кореневий стек: вкладки + екрани поверх них (картка, сет, сканер, івенти, налаштування, акаунт).
// Тут же: тема (світла / темна / як у системі), мова (англійська / українська) і онбординг при першому запуску,
// після якого — 3 безкоштовні скани і жорсткий пейвол: без тарифу Pro / Trader застосунок не відкривається (тарифу Free немає).
import { Ionicons } from "@expo/vector-icons";
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  useFonts,
} from "@expo-google-fonts/nunito";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Platform, View, useColorScheme } from "react-native";

import { applyLang, resolveLang, t } from "../src/i18n";
import { Onboarding } from "../src/Onboarding";
import { freeScansLeft } from "../src/plans";
import { loadPrefs, prefsLoaded, setPref, usePrefs } from "../src/prefs";
import { takePendingRoute } from "../src/themeRoute";
import { StackBottomNavGate } from "../src/BottomNav";
import { SwipeNav } from "../src/SwipeNav";
import { ToastHost } from "../src/toast";
import { applyTheme, colors, fonts, type ThemeName } from "../src/ui";
import "../src/accountData"; // слухач виходу з акаунта: перечитати колекцію, вішліст і сети

// Жорсткий пейвол: без тарифу (Pro або Trader) після онбордингу доступні пейвол, юридичні сторінки, сканер і картка.
// Решта екранів веде в сканер, поки є безкоштовні скани, а далі — на пейвол. Ліміт сканів стереже сам сканер:
// після третього скану людина ще має побачити результати й відкрити картку.
const OPEN_WITHOUT_PLAN = new Set(["/pro", "/privacy", "/terms", "/scan"]);
const openWithoutPlan = (path: string) => OPEN_WITHOUT_PLAN.has(path) || path.startsWith("/card/");

// Екран, відкритий за прямим посиланням (картка, івент, чат), кладемо поверх вкладок:
// без цього під ним нічого немає і в шапці зникає «назад» — глухий екран.
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function RootLayout() {
  // Шрифт іконок вантажимо разом із Nunito: інакше на першому відкритті кнопки ~1 с порожні кружечки.
  const [fontsLoaded] = useFonts({ ...Ionicons.font, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  const [ready, setReady] = useState(prefsLoaded());
  const prefs = usePrefs();
  const system = useColorScheme();
  const pathname = usePathname();

  useEffect(() => {
    loadPrefs().then((p) => {
      // Веб без тарифу: адреса сайту (QR на захисті, посилання) щоразу починається з онбордингу, а не зі сканера.
      // Тільки корінь — пряме посилання на картку чи сканер відкривається як є.
      if (Platform.OS === "web" && p.onboarded && p.plan === "free" && window.location.pathname === "/") setPref("onboarded", false);
      setReady(true);
    });
  }, []);

  const theme: ThemeName = prefs.theme === "system" ? (system === "dark" ? "dark" : "light") : prefs.theme;
  applyTheme(theme); // до рендера дітей: усі екрани беруть кольори вже нової теми
  const lang = resolveLang(prefs.language);
  applyLang(lang); // так само з мовою: t() в екранах уже бачить нову мову

  // Після зміни теми дерево перемонтовується. У вебі маршрут лишається в адресі; на телефоні навігатор зазвичай
  // зберігає стек сам — тоді повторний push відкрив би другий екран налаштувань. Повертаємо екран, лише якщо людину викинуло.
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const route = takePendingRoute();
    if (route && Platform.OS !== "web")
      setTimeout(() => {
        if (pathRef.current !== route) router.push(route as never);
      }, 0);
  }, [theme, lang]);

  // Тарифу Free немає: хто пройшов онбординг без тарифу, той має 3 безкоштовні скани, а далі бачить пейвол.
  const needsPlan = fontsLoaded && ready && prefs.onboarded && prefs.plan === "free";
  const scansLeft = freeScansLeft(prefs);
  // Людина в онбордингу обрала «Спершу тарифи»: не кидаємо її в сканер, навіть поки є безкоштовні скани.
  const plansFirst = useRef(false);
  useEffect(() => {
    if (!needsPlan || openWithoutPlan(pathname)) return;
    // setTimeout — щоб навігатор устиг змонтуватися.
    const timer = setTimeout(
      () => router.replace(scansLeft > 0 && !plansFirst.current ? "/scan" : { pathname: "/pro", params: { from: "onboarding" } }),
      0,
    );
    return () => clearTimeout(timer);
  }, [needsPlan, pathname, scansLeft]);

  if (!fontsLoaded || !ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <View key={`${theme}-${lang}`} style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <SwipeNav>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTintColor: colors.navy,
          headerTitleAlign: "center",
          headerTitleStyle: { color: colors.text, fontFamily: fonts.extrabold, fontSize: 17 },
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Mintbinder" }} />
        <Stack.Screen name="scan" options={{ headerShown: false, presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="card/[id]" options={{ title: t("Card") }} />
        <Stack.Screen name="set/[id]" options={{ title: t("Set") }} />
        <Stack.Screen name="event/[id]" options={{ title: "" }} />
        <Stack.Screen name="event/new" options={{ title: t("New event"), presentation: "modal" }} />
        <Stack.Screen name="event/edit/[id]" options={{ title: t("Edit event"), presentation: "modal" }} />
        <Stack.Screen name="event/invite/[id]" options={{ title: t("Invite friends"), presentation: "modal" }} />
        <Stack.Screen name="event/cohosts/[id]" options={{ title: t("Co-hosts"), presentation: "modal" }} />
        <Stack.Screen name="event/announce/[id]" options={{ title: t("New announcement"), presentation: "modal" }} />
        <Stack.Screen name="event/announcements/[id]" options={{ title: t("Announcements") }} />
        <Stack.Screen name="city/[name]" options={{ title: "" }} />
        <Stack.Screen name="cities" options={{ title: t("Cities") }} />
        <Stack.Screen name="my-events" options={{ title: t("Your Events") }} />
        <Stack.Screen name="user/[handle]" options={{ title: "" }} />
        <Stack.Screen name="friends" options={{ title: t("Friends") }} />
        <Stack.Screen name="chats/index" options={{ title: t("Chats") }} />
        <Stack.Screen name="chats/new" options={{ title: t("New chat"), presentation: "modal" }} />
        <Stack.Screen name="chats/[id]" options={{ title: "" }} />
        <Stack.Screen name="chats/group/[id]" options={{ title: t("Group info") }} />
        <Stack.Screen name="saved" options={{ title: t("Saved cards") }} />
        <Stack.Screen name="share-collection" options={{ title: t("Share collection") }} />
        <Stack.Screen name="history" options={{ title: t("Recently viewed") }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: "fullScreenModal" }} />
        <Stack.Screen name="settings" options={{ title: t("Settings") }} />
        <Stack.Screen name="alerts" options={{ title: t("Alerts") }} />
        <Stack.Screen name="atlas" options={{ title: t("Atlas") }} />
        {/* Пейвол — на весь екран: жорсткий пейвол відкривається через replace і стає кореневим, а не шторкою. */}
        <Stack.Screen name="pro" options={{ headerShown: false, presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="profile" options={{ title: t("Account") }} />
        <Stack.Screen name="login" options={{ title: t("Log in") }} />
        <Stack.Screen name="signup" options={{ title: t("Create account") }} />
        <Stack.Screen name="privacy" options={{ title: t("Privacy Policy") }} />
        <Stack.Screen name="terms" options={{ title: t("Terms of Use") }} />
      </Stack>
      </SwipeNav>
      <StackBottomNavGate />
      <ToastHost />
      {!prefs.onboarded && (
        <View accessibilityViewIsModal aria-modal style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <Onboarding
            onDone={(next) => {
              setPref("onboarded", true); // без тарифу далі сканер або пейвол відкриє перевірка тарифу вище
              plansFirst.current = next === "plans";
              if (next === "plans") router.replace({ pathname: "/pro", params: { from: "onboarding" } });
              else if (next === "scan" && prefs.plan !== "free") router.push("/scan");
              // Повернулись з пейволу в онбординг і обрали «Start scanning»: перевірка тарифу пейвол не чіпає, тож у сканер — тут.
              else if (next === "scan" && pathname === "/pro" && scansLeft > 0) router.replace("/scan");
            }}
          />
        </View>
      )}
    </View>
  );
}
