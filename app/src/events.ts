// Довідники для івентів: категорії, обкладинки, міста з координатами, формат дат.
import type { Cover, EventCategory, EventSummary, Visibility } from "./types";
import type { IconName } from "./ui";

export const CATEGORIES: { value: EventCategory; label: string; icon: IconName; color: string }[] = [
  { value: "trade_night", label: "Trade night", icon: "swap-horizontal", color: "#2F9E6E" },
  { value: "tournament", label: "Tournament", icon: "trophy", color: "#C9952B" },
  { value: "meetup", label: "Meetup", icon: "people", color: "#6793E6" },
  { value: "card_show", label: "Card show", icon: "storefront", color: "#D0453B" },
  { value: "release", label: "Release", icon: "sparkles", color: "#8E5BD0" },
  { value: "other", label: "Other", icon: "ellipsis-horizontal", color: "#5E6B80" },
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
  { value: "public", label: "Public", icon: "earth", hint: "Anyone can find it in Events and on the map." },
  { value: "friends", label: "Friends", icon: "people", hint: "Only your friends and people you invite." },
  { value: "private", label: "Invite only", icon: "lock-closed", hint: "Only people you invite can see it." },
];

/** Міста для швидкого вибору: центр міста — стартова точка мітки на карті; tz — щоб показувати місцевий час івенту. */
export const CITY_PRESETS: { city: string; lat: number; lng: number; tz: string }[] = [
  { city: "Warsaw", lat: 52.2297, lng: 21.0122, tz: "Europe/Warsaw" },
  { city: "Kraków", lat: 50.0647, lng: 19.945, tz: "Europe/Warsaw" },
  { city: "Wrocław", lat: 51.1079, lng: 17.0385, tz: "Europe/Warsaw" },
  { city: "Gdańsk", lat: 54.352, lng: 18.6466, tz: "Europe/Warsaw" },
  { city: "Poznań", lat: 52.4064, lng: 16.9252, tz: "Europe/Warsaw" },
  { city: "Kyiv", lat: 50.4501, lng: 30.5234, tz: "Europe/Kyiv" },
  { city: "Lviv", lat: 49.8397, lng: 24.0297, tz: "Europe/Kyiv" },
  { city: "Berlin", lat: 52.52, lng: 13.405, tz: "Europe/Berlin" },
  { city: "Prague", lat: 50.0755, lng: 14.4378, tz: "Europe/Prague" },
  { city: "Vienna", lat: 48.2082, lng: 16.3738, tz: "Europe/Vienna" },
  { city: "Paris", lat: 48.8566, lng: 2.3522, tz: "Europe/Paris" },
  { city: "London", lat: 51.5072, lng: -0.1276, tz: "Europe/London" },
  { city: "Amsterdam", lat: 52.3676, lng: 4.9041, tz: "Europe/Amsterdam" },
  { city: "New York", lat: 40.7128, lng: -74.006, tz: "America/New_York" },
  { city: "Chicago", lat: 41.8781, lng: -87.6298, tz: "America/Chicago" },
  { city: "Los Angeles", lat: 34.0522, lng: -118.2437, tz: "America/Los_Angeles" },
  { city: "Toronto", lat: 43.6532, lng: -79.3832, tz: "America/Toronto" },
  { city: "Tokyo", lat: 35.6762, lng: 139.6503, tz: "Asia/Tokyo" },
];

type When = { starts_at: string; ends_at?: string | null; city?: string };

/** Часовий пояс міста івенту (для відомих міст). Для інших — пояс телефона. */
export function eventTz(city?: string): string | undefined {
  if (!city) return undefined;
  const c = city.trim().toLowerCase();
  return CITY_PRESETS.find((p) => p.city.toLowerCase() === c)?.tz;
}

function fmt(iso: string | Date, tz: string | undefined, o: Intl.DateTimeFormatOptions): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  try {
    return d.toLocaleString("en-US", { ...o, timeZone: tz });
  } catch {
    return d.toLocaleString("en-US", o); // старий рушій без підтримки часових поясів
  }
}

/** Календарна дата «2026-12-05» у поясі міста — щоб групувати й порівнювати дні. */
const ymd = (iso: string | Date, tz?: string) => fmt(iso, tz, { year: "numeric", month: "2-digit", day: "2-digit" });

/** «Today», «Tomorrow», «Sat, Dec 12» — за місцевим часом івенту. */
export function dayLabel(iso: string, city?: string): string {
  const tz = eventTz(city);
  const day = ymd(iso, tz);
  if (day === ymd(new Date(), tz)) return "Today";
  if (day === ymd(new Date(Date.now() + 86_400_000), tz)) return "Tomorrow";
  return fmt(iso, tz, { weekday: "short", month: "short", day: "numeric" });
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
  return offset(tz) === offset(here) ? null : `Local time in ${city}`;
}

export function groupByDay(events: EventSummary[]): { key: string; label: string; weekday: string; items: EventSummary[] }[] {
  const groups = new Map<string, EventSummary[]>();
  events.forEach((e) => {
    const key = ymd(e.starts_at, eventTz(e.city));
    groups.set(key, [...(groups.get(key) ?? []), e]);
  });
  return [...groups.entries()].map(([key, items]) => ({
    key,
    label: dayLabel(items[0].starts_at, items[0].city),
    weekday: weekday(items[0].starts_at, items[0].city),
    items,
  }));
}

export const feeLabel = (fee: number | null) => (fee ? `$${fee % 1 ? fee.toFixed(2) : fee}` : "Free");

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
const REGION: Record<string, string> = {
  "America/": "North America",
  "Europe/": "Europe",
  "Asia/": "Asia & Pacific",
  "Australia/": "Asia & Pacific",
};
const CITY_TINTS = ["#D0453B", "#3E7CB1", "#2F9E6E", "#C9952B", "#8E5BD0", "#E07A3F", "#1B4284", "#C2477F", "#2A9D8F"];

export function cityRegion(city: string): string {
  const tz = eventTz(city);
  if (!tz) return "Other";
  return Object.entries(REGION).find(([p]) => tz.startsWith(p))?.[1] ?? "Other";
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
  const locale = tz.startsWith("America/") ? "en-US" : "en-GB";
  try {
    return new Date(iso).toLocaleString(locale, { timeZone: tz, timeZoneName: "short" }).split(" ").pop() ?? "";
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
