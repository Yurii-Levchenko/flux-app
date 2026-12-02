// Колекція користувача: один спільний стан для всіх екранів, оновлюється при поверненні на екран.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { ApiError, getPortfolio } from "./api";
import { t } from "./i18n";
import type { PortfolioResponse } from "./types";

type State = { data: PortfolioResponse | null; error: string | null; loading: boolean };

let state: State = { data: null, error: null, loading: false };
const listeners = new Set<(s: State) => void>();
let inflight: Promise<void> | null = null;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

export function refreshCollection(): Promise<void> {
  if (inflight) return inflight;
  emit({ loading: true });
  inflight = getPortfolio()
    .then((data) => emit({ data, error: null }))
    .catch((e) => emit({ error: e instanceof ApiError ? e.message : t("Could not load your collection.") }))
    .finally(() => {
      emit({ loading: false });
      inflight = null;
    });
  return inflight;
}

export function useCollection(): State & { refresh: () => Promise<void> } {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      refreshCollection();
    }, []),
  );
  return { ...s, refresh: refreshCollection };
}

/** Набір card_id, які вже є в колекції. */
export function ownedIds(data: PortfolioResponse | null): Set<string> {
  return new Set(data?.items.map((i) => i.card_id) ?? []);
}
