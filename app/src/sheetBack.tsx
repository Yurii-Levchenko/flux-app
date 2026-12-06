// Екран, відкритий поверх модального (пейвол, сканер, онбординг, форми івенту), iOS показує шторкою —
// і без кнопки «назад» у шапці: для нативного стеку шторки він перший. Даємо свою кнопку «Закрити».
import { router, useRootNavigationState, useRoute } from "expo-router";
import { Platform } from "react-native";

import { t } from "./i18n";
import { IconButton } from "./ui";

// Маршрути з presentation: "modal" / "fullScreenModal" з app/_layout.tsx.
const MODAL_ROUTES = new Set([
  "pro",
  "scan",
  "onboarding",
  "event/new",
  "event/edit/[id]",
  "event/invite/[id]",
  "event/cohosts/[id]",
  "event/announce/[id]",
  "chats/new",
]);

/** true, якщо на iOS нижче в стеку є модальний маршрут: тоді екран — шторка без «назад»
 *  (кожен наступний екран після модального iOS теж показує окремою шторкою). */
export function useShownAsSheet(): boolean {
  // Реактивний стан кореневого стеку + ключ саме цього екрана (а не верхнього): коли зверху відкривають
  // і закривають ще одну шторку, кнопка в нижній не губиться.
  const root = useRootNavigationState();
  const route = useRoute();
  if (Platform.OS !== "ios") return false; // на Android і у вебі шапка сама показує «назад»
  const routes = stackWith(root, route.key);
  const at = routes.findIndex((r) => r.key === route.key);
  return at > 0 && routes.slice(0, at).some((r) => MODAL_ROUTES.has(r.name));
}

type NavState = { routes: { key: string; name: string; state?: unknown }[] } | undefined;

// Корінь expo-router загорнутий у «__root»: шукаємо вкладений стек, у якому лежить екран.
function stackWith(state: NavState, key: string): { key: string; name: string }[] {
  if (!state) return [];
  if (state.routes.some((r) => r.key === key)) return state.routes;
  for (const r of state.routes) {
    const found = stackWith(r.state as NavState, key);
    if (found.length) return found;
  }
  return [];
}

/** Кнопка «Закрити» для лівого краю шапки шторки. */
export function SheetCloseButton() {
  return <IconButton icon="close" label={t("Close")} onPress={() => router.back()} />;
}
