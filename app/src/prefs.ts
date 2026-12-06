// Налаштування користувача на пристрої: тема, мова, валюта цін, перемикачі сповіщень, чи пройдено онбординг.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import type { LangPref } from "./i18n";
import type { Pain } from "./pains";
import type { Category } from "./types";

export type ThemePref = "system" | "light" | "dark";

export type Prefs = {
  theme: ThemePref;
  language: LangPref;
  /** Людина сама обрала мову в Settings. Поки ні — завжди англійська (ЦА — США), незалежно від мови пристрою. */
  languageChosen: boolean;
  onboarded: boolean;
  currency: "USD" | "EUR"; // USD — TCGplayer, EUR — Cardmarket
  dailySummary: boolean;
  targetReached: boolean;
  priceAlerts: boolean;
  sounds: boolean;
  /** Тариф. Оплата — демо: кнопка на пейволі вмикає тариф на цьому пристрої, нічого не списуючи. */
  plan: Plan;
  /** Скільки безкоштовних сканів без тарифу вже використано на цьому пристрої (ліміт — FREE_SCANS у plans.ts). */
  freeScansUsed: number;
  /** Що людина збирає (крок онбордингу «What do you collect?»): перша з обраних ігор відкривається на «Сетах». */
  collects: Category[];
  /** Що найбільше заважає (крок онбордингу «What slows you down?»): пейвол показує, як тариф це закриває. */
  pains: Pain[];
};

export type Plan = "free" | "pro" | "trader";

const KEY = "mintbinder.prefs";
const DEFAULTS: Prefs = { theme: "system", language: "en", languageChosen: false, onboarded: false, currency: "USD", dailySummary: false, targetReached: true, priceAlerts: true, sounds: true, plan: "free", freeScansUsed: 0, collects: [], pains: [] };

let current: Prefs = DEFAULTS;
let loading: Promise<Prefs> | null = null;
let ready = false;
const listeners = new Set<(p: Prefs) => void>();

export function loadPrefs(): Promise<Prefs> {
  loading ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) current = { ...DEFAULTS, ...JSON.parse(raw) };
      // Ранні версії зберігали «system» за замовчуванням — без явного вибору повертаємо англійську.
      if (!current.languageChosen) current = { ...current, language: "en" };
    } catch {
      // без збережених налаштувань працюємо зі стандартними
    }
    ready = true;
    listeners.forEach((l) => l(current));
    return current;
  })();
  return loading;
}

export async function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void> {
  current = { ...current, [key]: value, ...(key === "language" ? { languageChosen: true } : {}) };
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => undefined);
}

export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    listeners.add(setPrefs);
    // Не .then(setPrefs): проміс тримає знімок з першого завантаження, а екран після зміни теми
    // перемонтовується — і старий знімок затирав щойно обране значення.
    loadPrefs().then(() => setPrefs(current));
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);
  return prefs;
}

/** Налаштування вже прочитано з пам'яті пристрою (корінь застосунку чекає на це, щоб не блимала тема). */
export const prefsLoaded = () => ready;

/** Поточні налаштування без підписки (для форматування поза компонентами). */
export const getPrefs = () => current;
