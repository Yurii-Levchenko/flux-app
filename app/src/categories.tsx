// Категорії каталогу (ADR-0014): ряд чипів на «Сетах» і в «Колекції». Pokémon — з TCGdex напряму, решта — через наш бекенд.
import { useRef } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";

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
  // Ряд перемонтовується разом з екраном категорії: показуємо активний чип, щоб він не ховався за краєм.
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
      {CATEGORIES.map((c) => (
        <View
          key={c.value}
          onLayout={value === c.value ? (e) => {
                  const x = Math.max(0, e.nativeEvent.layout.x - 24);
                  // Наступний кадр: у веб-версії ScrollView ще не знає ширини вмісту під час onLayout дочірнього елемента.
                  requestAnimationFrame(() => scroll.current?.scrollTo({ x, animated: false }));
                } : undefined}
        >
          <Chip label={categoryLabel(c.value)} active={value === c.value} onPress={() => onChange(c.value)} />
        </View>
      ))}
    </ScrollView>
  );
}
