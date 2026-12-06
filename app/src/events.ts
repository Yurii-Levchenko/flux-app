// Довідники для івентів: категорії, обкладинки, міста з координатами, формат дат.
// Підписи в константах позначені tk() і перекладаються там, де їх показують: t(c.label).
import { joinPhrases, locale, t, tk } from "./i18n";
import type { Cover, EventCategory, EventSummary, Visibility } from "./types";
import type { IconName } from "./ui";

export const CATEGORIES: { value: EventCategory; label: string; icon: IconName; color: string }[] = [
  { value: "trade_night", label: tk("Trade night"), icon: "swap-horizontal", color: "#2F9E6E" },
  { value: "tournament", label: tk("Tournament"), icon: "trophy", color: "#C9952B" },
  { value: "meetup", label: tk("Meetup"), icon: "people", color: "#6793E6" },
  { value: "card_show", label: tk("Card show"), icon: "storefront", color: "#D0453B" },
  { value: "release", label: tk("Release"), icon: "sparkles", color: "#8E5BD0" },
  { value: "other", label: tk("Other"), icon: "ellipsis-horizontal", color: "#5E6B80" },
];
export const category = (c: EventCategory) => CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[CATEGORIES.length - 1];

/** Обкладинки — двоколірні «градієнти» з фірмових кольорів (без картинок, щоб не завантажувати файли). */
export const COVERS: Record<Cover, [string, string]> = {
  navy: ["#1B4284", "#6793E6"],
  gold: ["#C9952B", "#F6C868"],
  sky: ["#3E7CB1", "#87AEC2"],
  sunset: ["#D0453B", "#F6A65A"],
  forest: ["#1F6E4F", "#46C58E"],
  berry: ["#6B2E8F", "#D06BA8"],
};

export const VISIBILITY: { value: Visibility; label: string; icon: IconName; hint: string }[] = [
  { value: "public", label: tk("Public"), icon: "earth", hint: tk("Anyone can find it in Events and on the map.") },
  { value: "friends", label: tk("Friends"), icon: "people", hint: tk("Only your friends and people you invite.") },
  { value: "private", label: tk("Invite only"), icon: "lock-closed", hint: tk("Only people you invite can see it.") },
];

/** Міста для швидкого вибору: центр міста — стартова точка мітки на карті; tz — щоб показувати місцевий час івенту.
 *  Назви міст зберігаються й ідуть в API англійською; tk() — лише щоб показувати їх перекладеними (cityName). */
export const CITY_PRESETS: { city: string; lat: number; lng: number; tz: string }[] = [
  { city: tk("Warsaw"), lat: 52.2297, lng: 21.0122, tz: "Europe/Warsaw" },
  { city: tk("Kraków"), lat: 50.0647, lng: 19.945, tz: "Europe/Warsaw" },
  { city: tk("Wrocław"), lat: 51.1079, lng: 17.0385, tz: "Europe/Warsaw" },
  { city: tk("Gdańsk"), lat: 54.352, lng: 18.6466, tz: "Europe/Warsaw" },
  { city: tk("Poznań"), lat: 52.4064, lng: 16.9252, tz: "Europe/Warsaw" },
  { city: tk("Kyiv"), lat: 50.4501, lng: 30.5234, tz: "Europe/Kyiv" },
  { city: tk("Lviv"), lat: 49.8397, lng: 24.0297, tz: "Europe/Kyiv" },
  { city: tk("Berlin"), lat: 52.52, lng: 13.405, tz: "Europe/Berlin" },
  { city: tk("Prague"), lat: 50.0755, lng: 14.4378, tz: "Europe/Prague" },
  { city: tk("Vienna"), lat: 48.2082, lng: 16.3738, tz: "Europe/Vienna" },
  { city: tk("Paris"), lat: 48.8566, lng: 2.3522, tz: "Europe/Paris" },
  { city: tk("London"), lat: 51.5072, lng: -0.1276, tz: "Europe/London" },
  { city: tk("Amsterdam"), lat: 52.3676, lng: 4.9041, tz: "Europe/Amsterdam" },
  { city: tk("New York"), lat: 40.7128, lng: -74.006, tz: "America/New_York" },
  { city: tk("Chicago"), lat: 41.8781, lng: -87.6298, tz: "America/Chicago" },
  { city: tk("Los Angeles"), lat: 34.0522, lng: -118.2437, tz: "America/Los_Angeles" },
  { city: tk("Houston"), lat: 29.7604, lng: -95.3698, tz: "America/Chicago" },
  { city: tk("Phoenix"), lat: 33.4484, lng: -112.074, tz: "America/Phoenix" },
  { city: tk("Toronto"), lat: 43.6532, lng: -79.3832, tz: "America/Toronto" },
  { city: tk("Tokyo"), lat: 35.6762, lng: 139.6503, tz: "Asia/Tokyo" },
];

/** Назва міста для показу людині: «Warsaw» → «Варшава». Невідомі міста (введені вручну) — як є. */
export function cityName(city: string): string {
  return CITY_PRESETS.some((p) => p.city === city) ? t(city) : city;
}

type When = { starts_at: string; ends_at?: string | null; city?: string };

/** Часовий пояс міста івенту (для відомих міст). Для інших — пояс телефона. */
export function eventTz(city?: string): string | undefined {
  if (!city) return undefined;
  const c = city.trim().toLowerCase();
  return CITY_PRESETS.find((p) => p.city.toLowerCase() === c)?.tz;
}

/** Дата/час для показу — мовою інтерфейсу (locale()); loc задають лише для службових порівнянь. */
function fmt(iso: string | Date, tz: string | undefined, o: Intl.DateTimeFormatOptions, loc: string = locale()): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  try {
    return d.toLocaleString(loc, { ...o, timeZone: tz });
  } catch {
    return d.toLocaleString(loc, o); // старий рушій без підтримки часових поясів
  }
}

/** Календарна дата «12/05/2026» у поясі міста — щоб групувати й порівнювати дні. Завжди en-US: мова інтерфейсу тут не важлива. */
const ymd = (iso: string | Date, tz?: string) => fmt(iso, tz, { year: "numeric", month: "2-digit", day: "2-digit" }, "en-US");

/** «Today» / «Tomorrow» за місцевим часом івенту (перекладено), інакше null. */
export function relativeDay(iso: string, city?: string): string | null {
  const tz = eventTz(city);
  const day = ymd(iso, tz);
  if (day === ymd(new Date(), tz)) return t("Today");
  if (day === ymd(new Date(Date.now() + 86_400_000), tz)) return t("Tomorrow");
  return null;
}

/** «Today», «Tomorrow», «Sat, Dec 12» — за місцевим часом івенту. */
export function dayLabel(iso: string, city?: string): string {
  return relativeDay(iso, city) ?? fmt(iso, eventTz(city), { weekday: "short", month: "short", day: "numeric" });
}

export const weekday = (iso: string, city?: string) => fmt(iso, eventTz(city), { weekday: "long" });
export const monthDay = (iso: string, city?: string) => fmt(iso, eventTz(city), { month: "short", day: "numeric" });
export const timeLabel = (iso: string, city?: string) => fmt(iso, eventTz(city), { hour: "numeric", minute: "2-digit" });

export function timeRange(e: When): string {
  const start = timeLabel(e.starts_at, e.city);
  if (!e.ends_at) return start;
  const tz = eventTz(e.city);
  const sameDate = ymd(e.starts_at, tz) === ymd(e.ends_at, tz);
  return sameDate ? `${start} – ${timeLabel(e.ends_at, e.city)}` : `${start} – ${dayLabel(e.ends_at, e.city)}, ${timeLabel(e.ends_at, e.city)}`;
}

/** Підпис часового поясу, коли він відрізняється від пояса телефона: «local time in New York». */
export function tzNote(city?: string): string | null {
  const tz = eventTz(city);
  if (!tz) return null;
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = (zone: string) => fmt(new Date(), zone, { timeZoneName: "shortOffset" }).split(" ").pop();
  return offset(tz) === offset(here) ? null : t("Local time in {city}", { city: cityName(city ?? "") });
}

/** label — «Tomorrow» / «Sat, Dec 12»; title — для заголовка стрічки: «Tomorrow» / «Dec 12». */
export function groupByDay(events: EventSummary[]): { key: string; label: string; title: string; weekday: string; items: EventSummary[] }[] {
  const groups = new Map<string, EventSummary[]>();
  events.forEach((e) => {
    const key = ymd(e.starts_at, eventTz(e.city));
    groups.set(key, [...(groups.get(key) ?? []), e]);
  });
  return [...groups.entries()].map(([key, items]) => ({
    key,
    label: dayLabel(items[0].starts_at, items[0].city),
    title: relativeDay(items[0].starts_at, items[0].city) ?? monthDay(items[0].starts_at, items[0].city),
    weekday: weekday(items[0].starts_at, items[0].city),
    items,
  }));
}

/** Вхід: «$15» / «$7.50» (англійською), «15 USD» / «7,50 USD» (українською); 0 або порожньо — «Free». */
export const feeLabel = (fee: number | null) =>
  fee ? new Intl.NumberFormat(locale(), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: fee % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(fee) : t("Free");

/** Посилання на маршрут у картах (Google Maps відкривається і на iOS, і на Android, і в браузері). */
export const directionsUrl = (e: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${e.lat},${e.lng}`;

// ---------- Місцевий час міста ↔ UTC (для форми івенту) ----------
function tzOffsetMs(date: Date, tz?: string): number {
  if (!tz) return -date.getTimezoneOffset() * 60_000;
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
  } catch {
    return -date.getTimezoneOffset() * 60_000;
  }
}

/** «5 грудня, 18:00 у Нью-Йорку» → момент часу (UTC). */
export function wallToUtc(y: number, m: number, d: number, minutes: number, city?: string): Date {
  const tz = eventTz(city);
  const guess = Date.UTC(y, m, d, 0, minutes);
  const first = guess - tzOffsetMs(new Date(guess), tz);
  // Повторна перевірка — на випадок переходу на літній/зимовий час між здогадкою і результатом.
  return new Date(guess - tzOffsetMs(new Date(first), tz));
}

/** Момент часу → дата й хвилини від півночі за місцевим часом міста. */
export function utcToWall(iso: string, city?: string): { y: number; m: number; d: number; minutes: number } {
  const local = new Date(new Date(iso).getTime() + tzOffsetMs(new Date(iso), eventTz(city)));
  return { y: local.getUTCFullYear(), m: local.getUTCMonth(), d: local.getUTCDate(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

// ---------- Міста: регіон, колір і значок (як список міст у Luma) ----------
// Регіон — англійський ключ (для групування й порівняння); показувати через t(region).
const REGION: Record<string, string> = {
  "America/": tk("North America"),
  "Europe/": tk("Europe"),
  "Asia/": tk("Asia & Pacific"),
  "Australia/": tk("Asia & Pacific"),
};
// Тони під білий текст картки міста: кожен дає ≥4,5:1 (світліші золотий, бірюзовий, помаранчевий не читались).
const CITY_TINTS = ["#D0453B", "#356DA0", "#1F7A52", "#8A6614", "#8E5BD0", "#B85A22", "#1B4284", "#C2477F", "#1F7A70"];

export function cityRegion(city: string): string {
  const tz = eventTz(city);
  if (!tz) return tk("Other");
  return Object.entries(REGION).find(([p]) => tz.startsWith(p))?.[1] ?? tk("Other");
}

export function cityTint(city: string): string {
  let h = 0;
  for (const ch of city) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CITY_TINTS[h % CITY_TINTS.length];
}

/** Скорочення пояса: «CET», «EST», «GMT+9». */
export function tzAbbr(iso: string, city?: string): string {
  const tz = eventTz(city);
  if (!tz) return "";
  // Скорочення пояса навмисно англійське (CET, EST) — його розуміють усі.
  const abbrLocale = tz.startsWith("America/") ? "en-US" : "en-GB";
  try {
    return new Date(iso).toLocaleString(abbrLocale, { timeZone: tz, timeZoneName: "short" }).split(" ").pop() ?? "";
  } catch {
    return "";
  }
}

/** «Tomorrow, 6:00 PM» / «Sat, Dec 12, 6:00 PM» — для «Your Events». */
export const whenShort = (e: { starts_at: string; city?: string }) => `${dayLabel(e.starts_at, e.city)}, ${timeLabel(e.starts_at, e.city)}`;

/** Заповнено 80 % місць і більше — «Near capacity», як у Luma. */
export function capacityState(e: { capacity: number | null; going_count: number }): "full" | "near" | null {
  if (!e.capacity) return null;
  if (e.going_count >= e.capacity) return "full";
  return e.going_count / e.capacity >= 0.8 ? "near" : null;
}

/**
 * «Picked for You»: до 4 івентів, які пасують саме цій людині. Сигнали (від сильніших):
 * друзі йдуть; місто з профілю; те саме місто/часовий пояс, що й телефон; категорії івентів, куди людина вже йде.
 * Свої івенти (іду / хост / цікаво) не беремо — вони вже у «Your Events». Немає жодного сигналу — найпопулярніші.
 */
export function pickForYou(
  events: EventSummary[],
  opts: { city?: string | null; myCategories?: EventCategory[] },
): { picked: EventSummary[]; reason: string } {
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tzOf = (city: string) => CITY_PRESETS.find((p) => p.city === city)?.tz;
  const cats = new Set(opts.myCategories ?? []);
  const pool = events.filter((e) => !e.is_host && !e.my_status);
  const scored = pool
    .map((e) => {
      const friends = e.friends_going.length > 0;
      const myCity = !!opts.city && e.city === opts.city;
      const nearby = tzOf(e.city) === deviceTz;
      const score = (friends ? 4 : 0) + (myCity ? 3 : 0) + (nearby ? 2 : 0) + (cats.has(e.category) ? 1 : 0);
      return { e, score, friends, myCity, nearby };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.starts_at.localeCompare(b.e.starts_at))
    .slice(0, 4);

  if (scored.length === 0) {
    const popular = [...pool].sort((a, b) => b.going_count + b.interested_count - (a.going_count + a.interested_count)).slice(0, 3);
    return { picked: popular.sort((a, b) => a.starts_at.localeCompare(b.starts_at)), reason: t("Popular right now") };
  }
  const reasons: string[] = [];
  if (scored.some((x) => x.myCity) && opts.city) reasons.push(t("In {city}", { city: cityName(opts.city) }));
  else if (scored.some((x) => x.nearby)) reasons.push(t("Near you"));
  if (scored.some((x) => x.friends)) reasons.push(t("Friends going"));
  if (!reasons.length) reasons.push(t("Like events you go to"));
  return { picked: scored.map((x) => x.e).sort((a, b) => a.starts_at.localeCompare(b.starts_at)), reason: joinPhrases(reasons) };
}
