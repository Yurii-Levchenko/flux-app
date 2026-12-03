// Категорії каталогу (ADR-0014): ряд чипів на «Сетах» і в «Колекції». Pokémon — з TCGdex напряму, решта — через наш бекенд.
import { ScrollView } from "react-native";

import { ApiError } from "./api";
import { t, tk } from "./i18n";
import type { Category } from "./types";
import { Chip } from "./ui";

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: "pokemon", label: "Pokémon" },
  { value: "onepiece", label: "One Piece" },
  { value: "magic", label: "Magic" },
  { value: "yugioh", label: "Yu-Gi-Oh!" },
  { value: "lorcana", label: "Lorcana" },
  { value: "sports", label: tk("Sports") },
];

/** Назви ігор — власні назви, не перекладаємо; «Спорт» — перекладаємо. */
export const categoryLabel = (c: Category): string => {
  const label = CATEGORIES.find((x) => x.value === c)?.label ?? c;
  return c === "sports" ? t(label) : label;
};

export const asCategory = (v: string | undefined | null): Category =>
  CATEGORIES.some((c) => c.value === v) ? (v as Category) : "pokemon";

/** Звідки ціни: підпис на екрані картки. */
export const sourceLabel = (source: string): string => source.replace(" (via TCGdex)", "").replace(" (eBay)", "");

/** Текст помилки каталогу: без ключа джерела — окреме пояснення, інакше — те, що сказав бекенд. */
export function catalogError(e: unknown, fallback: string): { message: string; retry: boolean } {
  if (e instanceof ApiError && e.code === "source_not_configured") {
    return { message: t("This catalog isn't connected on the server yet."), retry: false };
  }
  return { message: e instanceof ApiError ? e.message : fallback, retry: true };
}

export function CategoryChips({ value, onChange }: { value: Category; onChange: (c: Category) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
      {CATEGORIES.map((c) => (
        <Chip key={c.value} label={categoryLabel(c.value)} active={value === c.value} onPress={() => onChange(c.value)} />
      ))}
    </ScrollView>
  );
}
