// Болі колекціонера: крок онбордингу «Що тебе гальмує?» (можна кілька). Вибір зберігається в prefs.pains,
// а пейвол показує, як саме тариф їх закриває: людина бачить свої відповіді, а не загальний список функцій.
import { tk } from "./i18n";
import type { IconName } from "./ui";

export type Pain = "value" | "trust" | "grade" | "track" | "flip";

export const PAINS: { id: Pain; icon: IconName; label: string; fix: string; trader?: boolean }[] = [
  { id: "value", icon: "help-circle", label: tk("I don't know what my cards are worth"), fix: tk("Scan a card and see today's price in seconds") },
  { id: "trust", icon: "pricetags", label: tk("Every site shows a different price"), fix: tk("TCGplayer and Cardmarket side by side, with the update date") },
  { id: "grade", icon: "medal", label: tk("I'm not sure grading is worth the fee"), fix: tk("A clear verdict from real PSA 9 and PSA 10 sales") },
  { id: "track", icon: "albums", label: tk("My collection is scattered across notes and spreadsheets"), fix: tk("One collection, valued every day, with CSV import") },
  { id: "flip", icon: "trending-up", label: tk("I buy and sell, but miss the right moment"), fix: tk("Price history, forecast and Market spread"), trader: true },
];
