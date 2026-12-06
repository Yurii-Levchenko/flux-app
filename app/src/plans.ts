// Що показати про тариф на Home і в Settings. Тариф — демо на пристрої (prefs.plan), оплата не підключена.
// Тексти збігаються з пейволом (app/pro.tsx): PSA-ціни й порада щодо грейдингу — Pro, історія цін і прогноз — Trader.
import { router } from "expo-router";
import { Platform } from "react-native";

import { askToSignIn } from "./authGate";
import { t } from "./i18n";
import type { Plan } from "./prefs";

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
