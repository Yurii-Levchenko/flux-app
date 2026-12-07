// Вішліст («Збережені») і теги карток: один спільний стан для всіх екранів. Зміни показуємо одразу,
// а якщо сервер відповів помилкою — повертаємо як було.
import { useEffect, useState } from "react";

import { ApiError, getMarks, putMark, type MarkInput } from "./api";
import { t, tk } from "./i18n";
import type { CardMark, CardTag, Category } from "./types";
import type { IconName } from "./ui";

// Фіксований набір тегів: value зберігається на сервері, label — англійський ключ перекладу (показуємо через t()).
export const TAGS: { value: CardTag; label: string; icon: IconName; tone: "navy" | "gold" | "up" | "down" | "muted" }[] = [
  { value: "looking", label: tk("Looking for"), icon: "search", tone: "navy" },
  { value: "selling", label: tk("For sale"), icon: "pricetag", tone: "up" },
  { value: "trading", label: tk("For trade"), icon: "swap-horizontal", tone: "gold" },
  { value: "just_got", label: tk("Just pulled"), icon: "sparkles", tone: "gold" },
  { value: "to_grade", label: tk("To grade"), icon: "ribbon", tone: "muted" },
];

/** Підпис тегу мовою інтерфейсу. */
export const tagLabel = (tag: CardTag) => {
  const label = TAGS.find((x) => x.value === tag)?.label;
  return label ? t(label) : tag;
};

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
    .catch((e) => emit({ loaded: true, error: e instanceof ApiError ? e.message : t("Could not load saved cards.") }))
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

export type CardInfo = { cardId: string; name: string; setName?: string | null; image?: string | null; category?: Category };

// Сервер приймає картинки лише з каталогу TCGdex (їх бачать інші в профілі); фото інших ігор не надсилаємо.
const TCGDEX = "https://assets.tcgdex.net/";
const markImage = (image?: string | null) => (image?.startsWith(TCGDEX) ? image : null);

async function update(card: CardInfo, change: MarkInput): Promise<void> {
  const before = state.items.get(card.cardId);
  const optimistic: CardMark = {
    card_id: card.cardId,
    category: card.category ?? before?.category ?? "pokemon",
    name: before?.name ?? card.name,
    set_name: before?.set_name ?? card.setName ?? null,
    image: before?.image ?? markImage(card.image),
    saved: change.saved ?? before?.saved ?? false,
    tags: change.tags ?? before?.tags ?? [],
    updated_at: new Date().toISOString(),
  };
  const next = new Map(state.items);
  if (optimistic.saved || optimistic.tags.length) next.set(card.cardId, optimistic);
  else next.delete(card.cardId);
  emit({ items: next });
  try {
    const saved = await putMark(card.cardId, { ...change, name: card.name, set_name: card.setName ?? null, image: markImage(card.image), category: card.category ?? "pokemon" });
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
