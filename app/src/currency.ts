// Одна валюта для всіх цін (Settings → Currency). Джерела дають свою: TCGplayer — USD, Cardmarket — EUR;
// решту перераховуємо за курсом EUR→USD з бекенду (GET /fx — курс із налаштувань сервера, не біржовий).
// Перераховану ціну позначаємо «≈». Курсу ще немає (перший запуск без мережі) — показуємо валюту джерела.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import { getFx } from "./api";
import { getPrefs, usePrefs } from "./prefs";
import { money } from "./ui";

const KEY = "mintbinder.fx";
let eurUsd: number | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(rate: number | null) => void>();

function setRate(rate: number | null | undefined) {
  if (!rate || rate <= 0 || rate === eurUsd) return;
  eurUsd = rate;
  listeners.forEach((l) => l(rate));
}

/** Курс з пам'яті пристрою одразу, потім свіжий з бекенду. */
export function loadFx(): Promise<void> {
  loading ??= (async () => {
    const saved = Number(await AsyncStorage.getItem(KEY).catch(() => null));
    if (saved > 0) setRate(saved);
    try {
      const fx = await getFx();
      setRate(fx.eur_usd);
      if (fx.eur_usd) await AsyncStorage.setItem(KEY, String(fx.eur_usd));
    } catch {
      loading = null; // сервер спить або немає мережі — спробуємо наступного разу
    }
  })();
  return loading;
}

/** Ціна в іншій валюті; null — курсу немає або валюта невідома. */
export function convert(value: number, from: string, to: string): number | null {
  if (from === to) return value;
  if (!eurUsd) return null;
  if (from === "EUR" && to === "USD") return value * eurUsd;
  if (from === "USD" && to === "EUR") return value / eurUsd;
  return null;
}

/** Ціна у валюті з налаштувань: «$907.27» або «≈€782.13», якщо перераховано за курсом. */
export function price(value: number | null | undefined, from = "USD", approxMark = true): string {
  if (value === null || value === undefined) return money(value);
  const to = getPrefs().currency;
  const converted = convert(value, from, to);
  if (converted === null) return money(value, from);
  return from === to || !approxMark ? money(converted, to) : `≈${money(converted, to)}`;
}

/** Підписка екрана на валюту з налаштувань і курс: після зміни ціни перемальовуються. Повертає `price`. */
export function useMoney(): typeof price {
  usePrefs();
  const [, setTick] = useState(eurUsd);
  useEffect(() => {
    listeners.add(setTick);
    loadFx();
    return () => {
      listeners.delete(setTick);
    };
  }, []);
  return price;
}
