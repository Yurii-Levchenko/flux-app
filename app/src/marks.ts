// Вішліст («Збережені») і теги карток: один спільний стан для всіх екранів. Зміни показуємо одразу,
// а якщо сервер відповів помилкою — повертаємо як було.
import { useEffect, useState } from "react";

import { ApiError, getMarks, putMark, type MarkInput } from "./api";
import type { CardMark, CardTag } from "./types";
import type { IconName } from "./ui";

export const TAGS: { value: CardTag; label: string; icon: IconName; tone: "navy" | "gold" | "up" | "down" | "muted" }[] = [
  { value: "looking", label: "Looking for", icon: "search", tone: "navy" },
  { value: "selling", label: "For sale", icon: "pricetag", tone: "up" },
  { value: "trading", label: "For trade", icon: "swap-horizontal", tone: "gold" },
  { value: "just_got", label: "Just pulled", icon: "sparkles", tone: "gold" },
  { value: "to_grade", label: "To grade", icon: "ribbon", tone: "muted" },
];

export const tagLabel = (t: CardTag) => TAGS.find((x) => x.value === t)?.label ?? t;

type State = { items: Map<string, CardMark>; loaded: boolean; error: string | null };
let state: State = { items: new Map(), loaded: false, error: null };
const listeners = new Set<(s: State) => void>();
let inflight: Promise<void> | null = null;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

export function refreshMarks(): Promise<void> {
  inflight ??= getMarks()
    .then((r) => emit({ items: new Map(r.items.map((m) => [m.card_id, m])), loaded: true, error: null }))
    .catch((e) => emit({ loaded: true, error: e instanceof ApiError ? e.message : "Could not load saved cards." }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useMarks(): State {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    if (!state.loaded) refreshMarks();
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

export type CardInfo = { cardId: string; name: string; setName?: string | null; image?: string | null };

async function update(card: CardInfo, change: MarkInput): Promise<void> {
  const before = state.items.get(card.cardId);
  const optimistic: CardMark = {
    card_id: card.cardId,
    name: before?.name ?? card.name,
    set_name: before?.set_name ?? card.setName ?? null,
    image: before?.image ?? card.image ?? null,
    saved: change.saved ?? before?.saved ?? false,
    tags: change.tags ?? before?.tags ?? [],
    updated_at: new Date().toISOString(),
  };
  const next = new Map(state.items);
  if (optimistic.saved || optimistic.tags.length) next.set(card.cardId, optimistic);
  else next.delete(card.cardId);
  emit({ items: next });
  try {
    const saved = await putMark(card.cardId, { ...change, name: card.name, set_name: card.setName ?? null, image: card.image ?? null });
    const after = new Map(state.items);
    if (saved) after.set(card.cardId, saved);
    else after.delete(card.cardId);
    emit({ items: after });
  } catch (e) {
    const back = new Map(state.items);
    if (before) back.set(card.cardId, before);
    else back.delete(card.cardId);
    emit({ items: back });
    throw e;
  }
}

export const toggleSaved = (card: CardInfo) => update(card, { saved: !state.items.get(card.cardId)?.saved });

export function toggleTag(card: CardInfo, tag: CardTag) {
  const tags = state.items.get(card.cardId)?.tags ?? [];
  return update(card, { tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] });
}
