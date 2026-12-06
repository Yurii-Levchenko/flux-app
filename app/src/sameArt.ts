// Фото того самого арту для карток без фото в TCGdex (японський M2a, англійські трейнер-кіти тощо), для сітки сету.
// Тягнемо лише картки, до яких користувач догортав (по 24 за запит), і пам'ятаємо відповіді до перезапуску.
import { useCallback, useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import { getCardArt } from "./api";

const BATCH = 24;
const known = new Map<string, string | null>(); // id → URL фото або null (не знайшли)

/** Повертає фото для карток без власного фото і onScroll для ScrollView, щоб підвантажувати їх по ходу.
 * lazy=false — одразу всі (для сторінки пошуку, де карток і так небагато). */
export function useSameArt(ids: string[], lang: "en" | "ja", enabled: boolean, lazy = true) {
  const [images, setImages] = useState<Map<string, string>>(() => collect(ids));
  const [reach, setReach] = useState(BATCH); // скільки перших карток сітки вже «в полі зору»
  const pending = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    const want = ids.slice(0, lazy ? reach : ids.length).filter((id) => !known.has(id) && !pending.current.has(id));
    for (let i = 0; i < want.length; i += BATCH) {
      const batch = want.slice(i, i + BATCH);
      batch.forEach((id) => pending.current.add(id));
      getCardArt(batch, lang)
        .then((r) => {
          const found = new Map(r.items.map((a) => [a.id, a.image.replace(/\/high\.webp$/, "/low.webp")]));
          batch.forEach((id) => known.set(id, found.get(id) ?? null));
          setImages(collect(ids));
        })
        // Збій — просто лишаємо заглушки; наступне гортання спробує ще раз.
        .catch(() => undefined)
        .finally(() => batch.forEach((id) => pending.current.delete(id)));
    }
  }, [ids, lang, reach, enabled, lazy]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      if (!contentSize.height) return;
      // Частка сторінки до низу екрана плюс ще один екран наперед — стільки ж частки карток.
      const seen = Math.min(1, (contentOffset.y + layoutMeasurement.height * 2) / contentSize.height);
      const next = Math.ceil(seen * ids.length);
      setReach((r) => (next > r ? next : r));
    },
    [ids.length],
  );

  return { images, onScroll };
}

function collect(ids: string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const id of ids) {
    const img = known.get(id);
    if (img) m.set(id, img);
  }
  return m;
}
