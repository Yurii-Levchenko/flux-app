// Перетворення позицій портфеля на плитки для сітки карток.
import { apiImage } from "./api";
import type { TileCard } from "./cards";
import { cardImage } from "./catalog";
import type { PortfolioItem } from "./types";
import { money } from "./ui";

export function portfolioTile(i: PortfolioItem): TileCard {
  return {
    key: String(i.id),
    cardId: i.card_id,
    name: i.name,
    // Спорт — картинка з нашого бекенду (відносний шлях); TCGdex — висока якість, для сітки беремо легшу.
    image: i.image?.startsWith("/") ? apiImage(i.image) : cardImage(i.image?.replace(/\/high\.webp$/, ""), "low") ?? i.image ?? undefined,
    subtitle: i.set_name ?? undefined,
    price: i.unit_value !== null ? money(i.unit_value) : undefined,
    badge: i.condition === "graded" ? `${i.grade_company ?? ""} ${i.grade ?? ""}`.trim() : undefined,
    category: i.category,
  };
}
