// Перетворення позицій портфеля на плитки для сітки карток.
import type { TileCard } from "./cards";
import { cardImage } from "./catalog";
import type { PortfolioItem } from "./types";
import { money } from "./ui";

export function portfolioTile(i: PortfolioItem): TileCard {
  return {
    key: String(i.id),
    cardId: i.card_id,
    name: i.name,
    // Бекенд віддає картинку високої якості; для сітки беремо легшу.
    image: cardImage(i.image?.replace(/\/high\.webp$/, ""), "low") ?? i.image ?? undefined,
    subtitle: i.set_name ?? undefined,
    price: i.unit_value !== null ? money(i.unit_value) : undefined,
    badge: i.condition === "graded" ? `${i.grade_company ?? ""} ${i.grade ?? ""}`.trim() : undefined,
  };
}
