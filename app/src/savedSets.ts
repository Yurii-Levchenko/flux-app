// Збережені сети: один спільний стан для всіх екранів (як вішліст карток у marks.ts).
// Зміни показуємо одразу, а якщо сервер відповів помилкою — повертаємо як було.
import { useEffect, useState } from "react";

import { ApiError, deleteSavedSet, getSavedSets, putSavedSet } from "./api";
import { t } from "./i18n";
import type { SavedSet } from "./types";

export type SetRef = { setId: string; lang: "en" | "ja"; name: string; logo?: string | null };

/** Ключ сету: та сама назва сету може бути в англійському й японському каталозі. */
export const setKey = (lang: string, setId: string) => `${lang}:${setId}`;

type State = { items: Map<string, SavedSet>; loaded: boolean; error: string | null };
let state: State = { items: new Map(), loaded: false, error: null };
const listeners = new Set<(s: State) => void>();
let inflight: Promise<void> | null = null;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

export function refreshSavedSets(): Promise<void> {
  inflight ??= getSavedSets()
    .then((r) => emit({ items: new Map(r.items.map((s) => [setKey(s.lang, s.set_id), s])), loaded: true, error: null }))
    .catch((e) => emit({ loaded: true, error: e instanceof ApiError ? e.message : t("Could not load saved sets.") }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useSavedSets(): State {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    if (!state.loaded) refreshSavedSets();
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

/** Зберегти або прибрати сет. Повертає новий стан: true — збережено. */
export async function toggleSavedSet(set: SetRef): Promise<boolean> {
  const key = setKey(set.lang, set.setId);
  const before = state.items.get(key);
  const next = new Map(state.items);
  if (before) next.delete(key);
  else
    next.set(key, { set_id: set.setId, lang: set.lang, name: set.name, logo: set.logo ?? null, saved_at: new Date().toISOString() });
  emit({ items: next });
  try {
    if (before) {
      await deleteSavedSet(set.lang, set.setId);
    } else {
      const saved = await putSavedSet(set.lang, set.setId, { name: set.name, logo: set.logo ?? null });
      emit({ items: new Map(state.items).set(key, saved) });
    }
    return !before;
  } catch (e) {
    const back = new Map(state.items);
    if (before) back.set(key, before);
    else back.delete(key);
    emit({ items: back });
    throw e;
  }
}
