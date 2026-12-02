// Кореневий стек: вкладки + екрани поверх них (картка, сет, сканер, івенти, налаштування, акаунт).
// Тут же: тема (світла / темна / як у системі) і онбординг при першому запуску.
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  useFonts,
} from "@expo-google-fonts/nunito";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Platform, View, useColorScheme } from "react-native";

import { Onboarding } from "../src/Onboarding";
import { loadPrefs, prefsLoaded, setPref, usePrefs } from "../src/prefs";
import { takePendingRoute } from "../src/themeRoute";
import { ToastHost } from "../src/toast";
import { applyTheme, colors, fonts, type ThemeName } from "../src/ui";

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  const [ready, setReady] = useState(prefsLoaded());
  const prefs = usePrefs();
  const system = useColorScheme();

  useEffect(() => {
    loadPrefs().then(() => setReady(true));
  }, []);

  const theme: ThemeName = prefs.theme === "system" ? (system === "dark" ? "dark" : "light") : prefs.theme;
  applyTheme(theme); // до рендера дітей: усі екрани беруть кольори вже нової теми

  // Після зміни теми дерево перемонтовується. У вебі маршрут лишається в адресі, на телефоні повертаємо екран.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const route = takePendingRoute();
    if (route && Platform.OS !== "web") setTimeout(() => router.push(route as never), 0);
  }, [theme]);

  if (!fontsLoaded || !ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <View key={theme} style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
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
        <Stack.Screen name="card/[id]" options={{ title: "Card" }} />
        <Stack.Screen name="set/[id]" options={{ title: "Set" }} />
        <Stack.Screen name="event/[id]" options={{ title: "" }} />
        <Stack.Screen name="event/new" options={{ title: "New event", presentation: "modal" }} />
        <Stack.Screen name="event/edit/[id]" options={{ title: "Edit event", presentation: "modal" }} />
        <Stack.Screen name="event/invite/[id]" options={{ title: "Invite friends", presentation: "modal" }} />
        <Stack.Screen name="city/[name]" options={{ title: "" }} />
        <Stack.Screen name="cities" options={{ title: "Cities" }} />
        <Stack.Screen name="my-events" options={{ title: "Your Events" }} />
        <Stack.Screen name="user/[handle]" options={{ title: "" }} />
        <Stack.Screen name="friends" options={{ title: "Friends" }} />
        <Stack.Screen name="saved" options={{ title: "Saved cards" }} />
        <Stack.Screen name="history" options={{ title: "Recently viewed" }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: "fullScreenModal" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="alerts" options={{ title: "Alerts" }} />
        <Stack.Screen name="atlas" options={{ title: "Atlas" }} />
        <Stack.Screen name="pro" options={{ headerShown: false, presentation: "modal" }} />
        <Stack.Screen name="profile" options={{ title: "Account" }} />
        <Stack.Screen name="login" options={{ title: "Log in" }} />
        <Stack.Screen name="signup" options={{ title: "Create account" }} />
        <Stack.Screen name="privacy" options={{ title: "Privacy Policy" }} />
        <Stack.Screen name="terms" options={{ title: "Terms of Use" }} />
      </Stack>
      <ToastHost />
      {!prefs.onboarded && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <Onboarding onDone={() => setPref("onboarded", true)} />
        </View>
      )}
    </View>
  );
}
