// Лого Mintbinder (нова версія Дарини, 06.12.2026 — без покебола): іконка з картками й зіркою + словесний знак.
import { Image } from "expo-image";
import { Text, View } from "react-native";

import { tk } from "./i18n";
import { colors, fonts, isDark } from "./ui";

// Кольори словесного знака на світлому тлі (з брендбуку).
const BRAND_NAVY = "#001A44";
const BRAND_BLUE = "#1F5AEA";

/** Іконка темно-синя: на темному тлі без рамки її край губиться. */
const darkEdge = () => (isDark ? { borderWidth: 1, borderColor: colors.border } : null);

/** onLight — лого лежить на білій плашці (пейвол): тоді завжди брендові кольори, навіть у темній темі. */
export function Logo({ size = 34, onLight = false }: { size?: number; onLight?: boolean }) {
  // У темній темі темно-синій «mint» зливається з тлом — беремо колір основного тексту.
  const mint = onLight ? BRAND_NAVY : isDark ? colors.text : BRAND_NAVY;
  const binder = onLight || !isDark ? BRAND_BLUE : colors.blue;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Image source={require("../assets/logo-icon.png")} style={[{ width: size, height: size, borderRadius: size * 0.22 }, !onLight && darkEdge()]} />
      <Text style={{ fontFamily: fonts.black, fontSize: size * 0.78, letterSpacing: -0.6 }}>
        <Text style={{ color: mint }}>mint</Text>
        <Text style={{ color: binder }}>binder</Text>
      </Text>
    </View>
  );
}

/** Показувати як t(SLOGAN) — переклад під час рендера. */
export const SLOGAN = tk("Know the value. Seize the moment.");

/** Велика іконка застосунку на синій підкладці — як на першому слайді онбордингу й на екранах входу. */
export function LogoBadge({ size = 120 }: { size?: number }) {
  // logo-icon.png — квадрат на весь розмір (як вимагають iOS і Android), кути заокруглюємо тут.
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 4, overflow: "hidden", backgroundColor: colors.hero }, darkEdge()]}>
      <Image source={require("../assets/logo-icon.png")} style={{ width: "100%", height: "100%" }} contentFit="cover" />
    </View>
  );
}
