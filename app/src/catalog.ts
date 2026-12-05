// Каталог карток і сетів напряму з TCGdex (безкоштовний, без ключа, CORS дозволено). Ціни — через наш бекенд.
import { lang as uiLang, t } from "./i18n";

export type Lang = "en" | "ja";

/**
 * Підпис мови карток для вкладок («English» / «Japanese»). Ключ «English» у спільному словнику — назва мови
 * в перемикачі (лишається «English»), а тут потрібні «Англійські», тому для української — окремий ключ.
 */
export const cardLangLabel = (l: Lang): string => (l === "ja" ? t("Japanese") : uiLang === "uk" ? t("English cards") : "English");

/**
 * Короткі слова, які інші розділи перекладають інакше («Name» → «Ім'я» людини, «Saved» → «Збережено»).
 * Англійською показуємо як є, українською — окремий ключ зі словника карток.
 */
export const sortByNameLabel = (): string => (uiLang === "uk" ? t("Name (card sort)") : "Name");
export const savedTabLabel = (): string => (uiLang === "uk" ? t("Saved (collection tab)") : "Saved");

export type SetBrief = {
  id: string;
  name: string;
  logo?: string;
  symbol?: string;
  cardCount: { total: number; official: number };
};

export type CardBrief = { id: string; localId: string; name: string; image?: string };

export type SetDetail = SetBrief & {
  releaseDate?: string;
  serie?: { id: string; name: string };
  cards: CardBrief[];
};

export type SortField = "relevance" | "name" | "localId";

const BASE = "https://api.tcgdex.net/v2";
const cache = new Map<string, Promise<unknown>>();

function get<T>(path: string): Promise<T> {
  const hit = cache.get(path);
  if (hit) return hit as Promise<T>;
  const p = fetch(`${BASE}${path}`).then((r) => {
    if (!r.ok) throw new Error(`TCGdex ${r.status}`);
    return r.json();
  });
  p.catch(() => cache.delete(path));
  cache.set(path, p);
  return p as Promise<T>;
}

/** Картинка картки: low — для сіток, high — для екрана картки. */
export function cardImage(image: string | undefined | null, quality: "low" | "high" = "low"): string | undefined {
  return image ? `${image}/${quality}.webp` : undefined;
}

export function setLogo(set: { logo?: string; symbol?: string }): string | undefined {
  if (set.logo) return `${set.logo}.webp`;
  return set.symbol ? `${set.symbol}.webp` : undefined;
}

/** Сети цифрової гри TCG Pocket — це не фізичні картки, їх не показуємо. */
async function pocketSetIds(lang: Lang): Promise<Set<string>> {
  const serie = await get<{ sets: { id: string }[] }>(`/${lang}/series/tcgp`).catch(() => ({ sets: [] }));
  return new Set(serie.sets.map((s) => s.id));
}

const setIdOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf("-"));

/** Сети від нових до старих. */
export async function listSets(lang: Lang): Promise<SetBrief[]> {
  const [sets, skip] = await Promise.all([get<SetBrief[]>(`/${lang}/sets`), pocketSetIds(lang)]);
  return sets.filter((s) => !skip.has(s.id) && s.cardCount.total > 0).reverse();
}

export type Serie = { id: string; name: string };

/** Серії (епохи: Scarlet & Violet, Sword & Shield…) і до якої серії належить кожен сет — для фільтра в Sets. */
export async function seriesIndex(lang: Lang): Promise<{ series: Serie[]; setSerie: Map<string, string> }> {
  const list = await get<Serie[]>(`/${lang}/series`);
  const visible = list.filter((s) => s.id !== "tcgp");
  const details = await Promise.all(
    visible.map((s) => get<{ sets: { id: string }[] }>(`/${lang}/series/${encodeURIComponent(s.id)}`).catch(() => ({ sets: [] }))),
  );
  const setSerie = new Map<string, string>();
  details.forEach((d, i) => d.sets.forEach((set) => setSerie.set(set.id, visible[i].id)));
  // Від нових до старих — як і сети.
  return { series: visible.filter((s, i) => details[i].sets.length > 0).reverse(), setSerie };
}

/** Промо, енергії, тренерські набори — не «основні» сети. */
export const isSpecialSet = (s: { id: string; name: string }) =>
  /promo|energ|trainer kit|mcdonald|black star|starter|deck|collection|futsal|jumbo/i.test(s.name) || /p$/.test(s.id);

export const getSet = (lang: Lang, id: string) => get<SetDetail>(`/${lang}/sets/${encodeURIComponent(id)}`);

export async function searchCards(opts: {
  lang: Lang;
  name?: string;
  rarity?: string;
  illustrator?: string;
  sort?: SortField;
  page?: number;
  perPage?: number;
}): Promise<CardBrief[]> {
  const q = new URLSearchParams();
  if (opts.name) q.set("name", opts.name);
  if (opts.rarity) q.set("rarity", `eq:${opts.rarity}`);
  if (opts.illustrator) q.set("illustrator", `eq:${opts.illustrator}`);
  if (opts.sort && opts.sort !== "relevance") q.set("sort:field", opts.sort);
  q.set("pagination:page", String(opts.page ?? 1));
  q.set("pagination:itemsPerPage", String(opts.perPage ?? 30));
  const [cards, skip] = await Promise.all([get<CardBrief[]>(`/${opts.lang}/cards?${q.toString()}`), pocketSetIds(opts.lang)]);
  // Картки без фото в TCGdex (напр. увесь Celebrations Classic Collection) не ховаємо — показуємо заглушкою
  // з назвою й номером, але після карток з фото.
  const shown = cards.filter((c) => !skip.has(setIdOf(c.id)));
  return [...shown.filter((c) => c.image), ...shown.filter((c) => !c.image)];
}

export const listIllustrators = () => get<string[]>("/en/illustrators");

/** Рідкісності, які мають сенс у фільтрі (повний список TCGdex містить і службові значення). */
export const RARITIES = [
  "Common",
  "Uncommon",
  "Rare",
  "Rare Holo",
  "Double rare",
  "Ultra Rare",
  "Illustration rare",
  "Special illustration rare",
  "Hyper rare",
  "Secret Rare",
  "Shiny rare",
  "Promo",
];

export { setIdOf };
