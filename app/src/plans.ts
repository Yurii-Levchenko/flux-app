// Що показати про тариф на Home і в Settings. Тариф — демо на пристрої (prefs.plan), оплата не підключена.
// Тексти збігаються з пейволом (app/pro.tsx): PSA-ціни й порада щодо грейдингу — Pro, історія цін і прогноз — Trader.
import { router } from "expo-router";
import { Platform } from "react-native";

import { askToSignIn } from "./authGate";
import { t } from "./i18n";
import { getPrefs, setPref, type Plan, type Prefs } from "./prefs";

export type PlanSummary = {
  title: string;
  text: string;
  /** Підпис на кнопці; null — тариф уже найвищий, кнопку замінює позначка «Active». */
  cta: string | null;
};

export function planSummary(plan: Plan, freeCta: string): PlanSummary {
  if (plan === "trader") {
    return { title: "Mintbinder Trader", text: t("Your plan (demo): everything in Pro and Trader."), cta: null };
  }
  if (plan === "pro") {
    return { title: "Mintbinder Pro", text: t("Your plan (demo). Trader adds price history and forecasts."), cta: t("Upgrade") };
  }
  return { title: "Mintbinder Pro · Trader", text: t("PSA prices, grading advice, price history"), cta: freeCta };
}

/** Де скасувати підписку: App Store, Google Play, а у вебі — у налаштуваннях застосунку. */
export function cancelPlace(): string {
  if (Platform.OS === "ios") return t("your App Store settings");
  if (Platform.OS === "android") return t("Google Play subscriptions");
  return t("Mintbinder settings");
}

/** Створювати івенти можуть лише власники Trader; ходити на них (RSVP) — усі з акаунтом. */
export const canHost = (plan: Plan) => plan === "trader";

/** Кнопка «Створити івент»: гостя — на вхід, без Trader — на пейвол Trader (після оформлення відкриється форма). */
export function startNewEvent(signedIn: boolean, plan: Plan) {
  if (!signedIn) askToSignIn("create_event");
  else if (!canHost(plan)) router.push({ pathname: "/pro", params: { tier: "trader", from: "host" } });
  else router.push("/event/new");
}

/** Без тарифу — 3 безкоштовні скани: людина бачить, що сканер працює, і відкриває картку; далі — пейвол. */
export const FREE_SCANS = 3;

export const freeScansLeft = (prefs: Pick<Prefs, "plan" | "freeScansUsed">) =>
  prefs.plan === "free" ? Math.max(0, FREE_SCANS - prefs.freeScansUsed) : Infinity;

/** Рахуємо лише успішний скан (є відповідь сервера); помилка мережі чи розпізнавання скан не з'їдає. */
export function spendFreeScan() {
  const prefs = getPrefs();
  if (prefs.plan === "free") setPref("freeScansUsed", prefs.freeScansUsed + 1);
}

/** Відкрити пейвол з місця, де щось закрито тарифом: картка, графік, порада. */
export function openPaywall(tier: "pro" | "trader", from: string) {
  router.push({ pathname: "/pro", params: { tier, from } });
}
