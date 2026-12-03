// Історія переглядів карток (як «Нещодавно переглянуті» в інтернет-магазинах). Зберігається лише на пристрої.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import type { Category } from "./types";

export type Viewed = {
  cardId: string;
  name: string;
  image?: string | null;
  setName?: string | null;
  lang?: "en" | "ja";
  category?: Category;
  viewedAt: string;
};

const KEY = "mintbinder.history";
const MAX = 60;

let items: Viewed[] = [];
let loaded: Promise<void> | null = null;
const listeners = new Set<(v: Viewed[]) => void>();

function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      if (raw) items = JSON.parse(raw) as Viewed[];
    })
    .catch(() => undefined)
    .then(() => listeners.forEach((l) => l(items)));
  return loaded;
}

function save() {
  listeners.forEach((l) => l(items));
  AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(() => undefined);
}

export async function recordView(v: Omit<Viewed, "viewedAt">): Promise<void> {
  await load();
  items = [{ ...v, viewedAt: new Date().toISOString() }, ...items.filter((i) => i.cardId !== v.cardId)].slice(0, MAX);
  save();
}

export async function clearHistory(): Promise<void> {
  await load();
  items = [];
  save();
}

export function useHistory(): Viewed[] {
  const [v, setV] = useState(items);
  useEffect(() => {
    listeners.add(setV);
    load().then(() => setV(items));
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

/** Плитка для сітки карток. */
export const viewedTile = (v: Viewed) => ({
  key: `${v.cardId}-${v.viewedAt}`,
  cardId: v.cardId,
  name: v.name,
  image: v.image ? v.image.replace(/\/high\.webp$/, "/low.webp") : undefined,
  subtitle: v.setName ?? undefined,
  lang: v.lang,
  category: v.category,
});
