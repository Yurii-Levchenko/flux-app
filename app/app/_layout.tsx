import { Link, Stack } from "expo-router";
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
        <Stack.Screen
          name="index"
          options={{
            title: "Mintbinder",
            headerRight: () => (
              <Link href="/profile" style={{ color: colors.mintDark, fontWeight: "600", fontSize: 16, paddingHorizontal: 8 }}>
                Profile
              </Link>
            ),
          }}
        />
        <Stack.Screen name="card/[id]" options={{ title: "Card" }} />
        <Stack.Screen name="portfolio" options={{ title: "My collection" }} />
        <Stack.Screen name="profile" options={{ title: "Profile" }} />
        <Stack.Screen name="login" options={{ title: "Log in" }} />
        <Stack.Screen name="signup" options={{ title: "Create account" }} />
      </Stack>
    </>
  );
}
