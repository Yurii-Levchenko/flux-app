// Лого Mintbinder: іконка з branding.pdf + словесний знак у кольорах бренду.
import { Image } from "expo-image";
import { Text, View } from "react-native";

import { tk } from "./i18n";
import { colors, fonts } from "./ui";

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Image source={require("../assets/logo-icon.png")} style={{ width: size, height: size, borderRadius: size * 0.22 }} />
      <Text style={{ fontFamily: fonts.black, fontSize: size * 0.78, letterSpacing: -0.6 }}>
        <Text style={{ color: colors.navyDark }}>mint</Text>
        <Text style={{ color: colors.blue }}>binder</Text>
      </Text>
    </View>
  );
}

/** Показувати як t(SLOGAN) — переклад під час рендера. */
export const SLOGAN = tk("Know the value. Seize the moment.");
