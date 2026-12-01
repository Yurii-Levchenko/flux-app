// Налаштування користувача на пристрої: валюта цін і перемикачі сповіщень.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

export type Prefs = {
  currency: "USD" | "EUR"; // USD — TCGplayer, EUR — Cardmarket
  dailySummary: boolean;
  targetReached: boolean;
  priceAlerts: boolean;
  sounds: boolean;
};

const KEY = "mintbinder.prefs";
const DEFAULTS: Prefs = { currency: "USD", dailySummary: false, targetReached: true, priceAlerts: true, sounds: true };

let current: Prefs = DEFAULTS;
let loaded = false;
const listeners = new Set<(p: Prefs) => void>();

async function load(): Promise<Prefs> {
  if (!loaded) {
    loaded = true;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) current = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      // без збережених налаштувань працюємо зі стандартними
    }
    listeners.forEach((l) => l(current));
  }
  return current;
}

export async function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void> {
  current = { ...current, [key]: value };
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => undefined);
}

export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    listeners.add(setPrefs);
    load().then(setPrefs);
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);
  return prefs;
}
