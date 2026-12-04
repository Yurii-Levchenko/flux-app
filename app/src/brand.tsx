// Лого Mintbinder: іконка з branding.pdf + словесний знак у кольорах бренду.
import { Image } from "expo-image";
import { Text, View } from "react-native";

import { tk } from "./i18n";
import { colors, fonts, isDark } from "./ui";

// Кольори словесного знака на світлому тлі (з брендбуку).
const BRAND_NAVY = "#122F5F";
const BRAND_BLUE = "#6793E6";

/** onLight — лого лежить на білій плашці (пейвол): тоді завжди брендові кольори, навіть у темній темі. */
export function Logo({ size = 34, onLight = false }: { size?: number; onLight?: boolean }) {
  // У темній темі темно-синій «mint» зливається з тлом — беремо колір основного тексту.
  const mint = onLight ? BRAND_NAVY : isDark ? colors.text : BRAND_NAVY;
  const binder = onLight ? BRAND_BLUE : colors.blue;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Image source={require("../assets/logo-icon.png")} style={{ width: size, height: size, borderRadius: size * 0.22 }} />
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
  // logo-icon.png — уже готова іконка із заокругленими кутами на білому тлі: показуємо її на весь розмір
  // і обрізаємо кути трохи ширшим радіусом, щоб біле тло в кутах не просвічувало.
  const pad = Math.round(size / 30);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 4, overflow: "hidden", backgroundColor: colors.hero }}>
      <Image source={require("../assets/logo-icon.png")} style={{ width: size + pad * 2, height: size + pad * 2, margin: -pad }} contentFit="cover" />
    </View>
  );
}
