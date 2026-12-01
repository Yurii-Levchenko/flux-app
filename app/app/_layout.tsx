import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { colors } from "../src/ui";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.mintDark,
          headerTitleStyle: { color: colors.text, fontWeight: "700" },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: "Mintbinder" }} />
        <Stack.Screen name="card/[id]" options={{ title: "Card" }} />
        <Stack.Screen name="portfolio" options={{ title: "My collection" }} />
      </Stack>
    </>
  );
}
