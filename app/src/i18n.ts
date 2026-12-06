// Мова інтерфейсу (англійська / українська). Ключ перекладу — сам англійський текст:
//   t("Events")                      → «Події»
//   t("Hosted by {name}", { name })  → «Організовує {name}» з підстановкою
//   tn(n, "{n} event", "{n} events") → «1 подія / 3 події / 5 подій» (три форми множини в українській)
//   tc("tile", "Register")           → окремий (напр. коротший) переклад для контексту, ключ "tile::Register"
//   tk("Trade night")                → нічого не перекладає, лише позначає текст у константах модуля;
//                                      перекладаємо там, де показуємо: t(c.label)
// Чому не t() у константах: модулі виконуються один раз, а мову можна змінити без перезапуску.
// Немає перекладу → показуємо англійський текст (нічого не ламається). Перевірка: `node scripts/i18n-check.mjs`.
import { ukAccount } from "./i18n/uk-account";
import { ukCards } from "./i18n/uk-cards";
import { ukCommon } from "./i18n/uk-common";
import { ukEvents } from "./i18n/uk-events";

export type AppLang = "en" | "uk";
export type LangPref = "system" | AppLang;

const UK: Record<string, string> = { ...ukCommon, ...ukCards, ...ukEvents, ...ukAccount };

// Жива прив'язка, як у теми: корінь застосунку викликає applyLang() до рендера і перемонтовує дерево.
export let lang: AppLang = "en";

export function applyLang(next: AppLang): void {
  lang = next;
}

/** Мова телефона/браузера: українська, якщо системна мова — uk, інакше англійська. */
export function deviceLang(): AppLang {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? "";
    if (locale.toLowerCase().startsWith("uk")) return "uk";
    const nav = typeof navigator !== "undefined" ? (navigator as { languages?: readonly string[] }).languages : undefined;
    if (nav?.[0]?.toLowerCase().startsWith("uk")) return "uk";
  } catch {
    // без Intl — англійська
  }
  return "en";
}

export const resolveLang = (pref: LangPref): AppLang => (pref === "system" ? deviceLang() : pref);

/** Локаль для дат, часу й грошей. */
export const locale = (): string => (lang === "uk" ? "uk-UA" : "en-US");

type Vars = Record<string, string | number>;

function fill(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function t(en: string, vars?: Vars): string {
  return fill(lang === "uk" ? (UK[en] ?? en) : en, vars);
}

/**
 * Переклад з контекстом — коли те саме англійське слово українською звучить інакше або має бути коротшим:
 * tc("tile", "Register") шукає ключ "tile::Register" («Записатися»), а якщо його немає — звичайний t("Register").
 */
export function tc(context: string, en: string, vars?: Vars): string {
  const own = lang === "uk" ? UK[`${context}::${en}`] : undefined;
  return own !== undefined ? fill(own, vars) : t(en, vars);
}

/** Позначка для текстів у константах модуля (перекладаються пізніше через t()). */
export const tk = <T extends string>(en: T): T => en;

/** Українська форма множини: 1, 21 → one; 2–4, 22–24 → few; 0, 5–20, 25… → many. */
function ukForm(n: number): 0 | 1 | 2 {
  const a = Math.abs(Math.trunc(n));
  if (a % 10 === 1 && a % 100 !== 11) return 0;
  if (a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14)) return 1;
  return 2;
}

/**
 * Множина. Англійською: one / other. Українською словник містить ключ "one|other" зі значенням
 * "форма для 1|для 2–4|для 5+", напр. "{n} event|{n} events": "{n} подія|{n} події|{n} подій".
 * {n} підставляється автоматично.
 */
export function tn(n: number, one: string, other: string, vars?: Vars): string {
  const all = { n, ...vars };
  if (lang !== "uk") return fill(n === 1 ? one : other, all);
  const forms = UK[`${one}|${other}`]?.split("|");
  if (!forms || forms.length !== 3) return fill(n === 1 ? one : other, all);
  return fill(forms[ukForm(n)], all);
}

/** «Поруч із тобою, друзі йдуть»: фрагменти через кому, з малої літери після першого.
 * Абревіатури й назви (PSA, TCGplayer) не чіпаємо — у них друга літера велика. */
export function joinPhrases(parts: string[]): string {
  return parts
    .map((p, i) => (i && p.length > 1 && p[1] === p[1].toLocaleLowerCase() ? p.charAt(0).toLocaleLowerCase() + p.slice(1) : p))
    .join(", ");
}
