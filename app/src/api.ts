// Клієнт API Flux. Контракт — api/CONTRACT.md.
import { Platform } from "react-native";

import { getDeviceId } from "./deviceId";
import { t } from "./i18n";
import { accessToken } from "./supabase";
import type {
  CardMark,
  Category,
  CardTag,
  CityCount,
  Announcement,
  Chat,
  ChatMessage,
  EventDetail,
  EventInput,
  EventScope,
  EventSummary,
  EventCategory,
  FriendsResponse,
  GradeAdvice,
  GradeAdviceRequest,
  Me,
  PortfolioItem,
  PortfolioResponse,
  PriceHistory,
  PriceResponse,
  Profile,
  PublicProfile,
  SavedSet,
  ScanResponse,
  SetCardsResponse,
  SetsResponse,
  UserOut,
} from "./types";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://flux-api-6s2b.onrender.com").replace(/\/$/, "");

// Безкоштовний Render засинає: перший запит після паузи йде до хвилини.
const TIMEOUT_MS = 70_000;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfter: number | null = null,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers = new Headers(init.headers);
  // Без реєстрації користувача визначає ID пристрою; якщо людина увійшла — діє токен акаунта.
  headers.set("X-Device-Id", await getDeviceId());
  const token = await accessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const res = await fetch(`${API_URL}${path}`, { ...init, headers, signal: controller.signal });
    if (res.status === 204) return undefined as T;
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = typeof body?.detail === "string" ? body.detail : t("Something went wrong. Please try again.");
      const retry = Number(res.headers.get("Retry-After"));
      throw new ApiError(res.status, body?.code ?? "unknown", detail, Number.isFinite(retry) && retry > 0 ? retry : null);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === "AbortError") {
      throw new ApiError(0, "timeout", t("The server is taking too long. Please try again in a moment."));
    }
    throw new ApiError(0, "network", t("No connection to the server. Check your internet and try again."));
  } finally {
    clearTimeout(timer);
  }
}

const json = (body: unknown): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Будить сервер заздалегідь, поки людина фотографує картку. Помилки ігноруємо. */
export function warmUp(): void {
  fetch(`${API_URL}/health/live`).catch(() => undefined);
}

/** Фото для скану: з камери або з галереї. У вебі може бути File. */
export type PhotoAsset = { uri: string; mimeType?: string | null; fileName?: string | null; file?: Blob | null };

/** FormData з фото в полі `image`. */
async function imageForm(asset: PhotoAsset, fallbackName: string): Promise<FormData> {
  const form = new FormData();
  const type = asset.mimeType ?? "image/jpeg";
  if (Platform.OS === "web") {
    // У вебі image-picker дає File або blob:/data: URL.
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    form.append("image", blob, asset.fileName ?? fallbackName);
  } else {
    // React Native приймає {uri, name, type} як файл у FormData.
    form.append("image", { uri: asset.uri, name: asset.fileName ?? fallbackName, type } as unknown as Blob);
  }
  return form;
}

export async function scanCard(asset: PhotoAsset): Promise<ScanResponse> {
  return request<ScanResponse>("/scan", { method: "POST", body: await imageForm(asset, "card.jpg") });
}

/** Pokémon — без параметра (як було); інші категорії — ?category=. */
const categoryQuery = (category: Category = "pokemon") => (category === "pokemon" ? "" : `?category=${category}`);

export const getPrice = (cardId: string, category?: Category) =>
  request<PriceResponse>(`/price/${encodeURIComponent(cardId)}${categoryQuery(category)}`);

/** Курс EUR→USD з налаштувань сервера — для показу всіх цін в одній валюті. */
export const getFx = () => request<{ eur_usd: number | null; source: string }>("/fx");

/** Фото того самого арту для японських карток без фото (до 24 id). */
export const getCardArt = (ids: string[], lang: "en" | "ja") =>
  request<{ items: { id: string; image: string; source: string }[] }>(`/card-art?ids=${encodeURIComponent(ids.join(","))}&lang=${lang}`);

export const getPriceHistory = (cardId: string, days = 3650) =>
  request<PriceHistory>(`/price-history/${encodeURIComponent(cardId)}?days=${days}`);

/** Зображення з бекенду (спортивні картки) приходять відносним шляхом — клеїмо до адреси API. */
export const apiImage = (image: string | null | undefined): string | undefined =>
  image ? (image.startsWith("/") ? `${API_URL}${image}` : image) : undefined;

// ---------- Каталог за категоріями ----------
export const listCatalogSets = (category: Category) => request<SetsResponse>(`/sets?category=${category}`);

export const getSetCards = (category: Category, setId: string, offset = 0) =>
  request<SetCardsResponse>(`/sets/${encodeURIComponent(setId)}/cards?category=${category}&offset=${offset}`);

export const getGradeAdvice = (data: GradeAdviceRequest) =>
  request<GradeAdvice>("/grade-advice", { method: "POST", ...json(data) });

export const getPortfolio = () => request<PortfolioResponse>("/portfolio");

export type AddOptions = { purchasePrice?: number; grade?: { company: string; grade: string }; category?: Category };

/** Додати картку: raw або слаб (грейдована, напр. PSA 10). */
export const addToPortfolio = (cardId: string, opts: AddOptions = {}) =>
  request<PortfolioItem>("/portfolio", {
    method: "POST",
    ...json({
      card_id: cardId,
      category: opts.category ?? "pokemon",
      quantity: 1,
      condition: opts.grade ? "graded" : "raw",
      grade_company: opts.grade?.company ?? null,
      grade: opts.grade?.grade ?? null,
      purchase_price: opts.purchasePrice ?? null,
    }),
  });

export type RawCondition = "NM" | "LP" | "MP" | "HP" | "DMG";

/** Повна позиція для POST /portfolio: шторка «Додати в колекцію» та імпорт файлу. */
export type ImportRow = {
  card_id: string;
  category: Category;
  quantity: number;
  condition: "raw" | "graded";
  grade_company: string | null;
  grade: string | null;
  variant: string | null;
  purchase_price: number | null;
  raw_condition?: RawCondition | null;
  acquired_on?: string | null;
  note?: string | null;
};

export const addPortfolioItem = (row: ImportRow) => request<PortfolioItem>("/portfolio", { method: "POST", ...json(row) });
export const importPortfolioItem = addPortfolioItem;

export const removeFromPortfolio = (itemId: number) =>
  request<void>(`/portfolio/${itemId}`, { method: "DELETE" });

export const getMe = () => request<Me>("/me");

/** Після входу: картки, зібрані без реєстрації, переходять в акаунт. */
export const claimDevice = () => request<{ moved_items: number }>("/me/claim-device", { method: "POST" });

export const exportMyData = () => request<unknown>("/me/export");

export const deleteAccount = () => request<void>("/me", { method: "DELETE" });

// ---------- Вішліст і теги ----------
export const getMarks = () => request<{ items: CardMark[] }>("/marks");

export type MarkInput = { saved?: boolean; tags?: CardTag[]; name?: string; set_name?: string | null; image?: string | null; category?: Category };

/** null — картку прибрано і з вішліста, і з тегів. */
export const putMark = (cardId: string, data: MarkInput) =>
  request<CardMark | null>(`/marks/${encodeURIComponent(cardId)}`, { method: "PUT", ...json(data) });

// ---------- Збережені сети ----------
export const getSavedSets = () => request<{ items: SavedSet[] }>("/saved-sets");
const savedSetPath = (lang: string, setId: string, category: Category) =>
  `/saved-sets/${lang}/${encodeURIComponent(setId)}${category === "pokemon" ? "" : `?category=${category}`}`;
export const putSavedSet = (lang: string, setId: string, data: { name: string; logo: string | null }, category: Category = "pokemon") =>
  request<SavedSet>(savedSetPath(lang, setId, category), { method: "PUT", ...json(data) });
export const deleteSavedSet = (lang: string, setId: string, category: Category = "pokemon") =>
  request<void>(savedSetPath(lang, setId, category), { method: "DELETE" });

// ---------- Профіль і друзі ----------
export const getMyProfile = () => request<Profile>("/me/profile");
export const updateMyProfile = (data: { handle: string; display_name: string; city?: string | null; bio?: string | null }) =>
  request<Profile>("/me/profile", { method: "PUT", ...json(data) });
export const searchUsers = (q: string) => request<UserOut[]>(`/users/search?q=${encodeURIComponent(q)}`);
export const getUser = (handle: string) => request<PublicProfile>(`/users/${encodeURIComponent(handle)}`);
export const getFriends = () => request<FriendsResponse>("/friends");
export const requestFriend = (handle: string) => request<UserOut>("/friends/requests", { method: "POST", ...json({ handle }) });
export const acceptFriend = (requestId: number) => request<Profile>(`/friends/requests/${requestId}/accept`, { method: "POST" });
export const dropFriendRequest = (requestId: number) => request<void>(`/friends/requests/${requestId}`, { method: "DELETE" });
export const removeFriend = (handle: string) => request<void>(`/friends/${encodeURIComponent(handle)}`, { method: "DELETE" });

// ---------- Івенти ----------
export type EventFilters = {
  scope?: EventScope;
  city?: string;
  q?: string;
  categories?: EventCategory[];
  bbox?: [number, number, number, number];
  limit?: number;
  offset?: number;
};

export function listEvents(f: EventFilters = {}) {
  const q = new URLSearchParams();
  if (f.scope && f.scope !== "all") q.set("scope", f.scope);
  if (f.city) q.set("city", f.city);
  if (f.q?.trim()) q.set("q", f.q.trim());
  f.categories?.forEach((c) => q.append("category", c));
  if (f.bbox) q.set("bbox", f.bbox.join(","));
  if (f.limit) q.set("limit", String(f.limit));
  if (f.offset) q.set("offset", String(f.offset));
  const qs = q.toString();
  return request<{ items: EventSummary[]; total: number }>(`/events${qs ? `?${qs}` : ""}`);
}

export const listCities = () => request<CityCount[]>("/events/cities");
export const getEvent = (id: number | string) => request<EventDetail>(`/events/${id}`);
export const createEvent = (data: EventInput) => request<EventDetail>("/events", { method: "POST", ...json(data) });
export const updateEvent = (id: number | string, data: Partial<EventInput>) =>
  request<EventDetail>(`/events/${id}`, { method: "PATCH", ...json(data) });
export const deleteEvent = (id: number | string) => request<void>(`/events/${id}`, { method: "DELETE" });
export const rsvpEvent = (id: number | string, status: "going" | "interested" | "declined" | "none") =>
  request<EventDetail>(`/events/${id}/rsvp`, { method: "PUT", ...json({ status }) });
// ---------- Чати ----------
export const listChats = () => request<{ items: Chat[]; unread_total: number }>("/chats");
export const getUnreadChats = () => request<{ unread: number }>("/chats/unread");
export const createChat = (handles: string[], title?: string | null) =>
  request<Chat>("/chats", { method: "POST", ...json({ handles, title: title || null }) });
export const getChat = (id: number | string) => request<Chat>(`/chats/${id}`);
export const leaveChat = (id: number | string) => request<void>(`/chats/${id}/leave`, { method: "POST" });
export const renameChat = (id: number | string, title: string) =>
  request<Chat>(`/chats/${id}`, { method: "PATCH", ...json({ title }) });
export const addChatMembers = (id: number | string, handles: string[]) =>
  request<Chat>(`/chats/${id}/members`, { method: "POST", ...json({ handles }) });
export const removeChatMember = (id: number | string, handle: string) =>
  request<Chat>(`/chats/${id}/members/${encodeURIComponent(handle)}`, { method: "DELETE" });
/** Фото групи: сервер сам обріже до квадрата. */
export const setChatAvatar = async (id: number | string, asset: PhotoAsset) =>
  request<Chat>(`/chats/${id}/avatar`, { method: "PUT", body: await imageForm(asset, "group.jpg") });
export const removeChatAvatar = (id: number | string) => request<Chat>(`/chats/${id}/avatar`, { method: "DELETE" });
export const getMessages = (id: number | string, opts: { before_id?: number; after_id?: number; limit?: number } = {}) => {
  const qs = Object.entries(opts)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return request<{ items: ChatMessage[]; has_more: boolean }>(`/chats/${id}/messages${qs ? `?${qs}` : ""}`);
};
export const sendMessage = (id: number | string, body: string) =>
  request<ChatMessage>(`/chats/${id}/messages`, { method: "POST", ...json({ body }) });
export const markChatRead = (id: number | string) => request<void>(`/chats/${id}/read`, { method: "POST" });

export const listAnnouncements = (id: number | string) =>
  request<{ items: Announcement[] }>(`/events/${id}/announcements`);
export const createAnnouncement = (id: number | string, data: { title?: string | null; body: string }) =>
  request<Announcement>(`/events/${id}/announcements`, { method: "POST", ...json(data) });
export const deleteAnnouncement = (id: number | string, announcementId: number) =>
  request<void>(`/events/${id}/announcements/${announcementId}`, { method: "DELETE" });
export const addCohost = (id: number | string, handle: string) =>
  request<EventDetail>(`/events/${id}/cohosts`, { method: "POST", ...json({ handle }) });
export const removeCohost = (id: number | string, handle: string) =>
  request<EventDetail>(`/events/${id}/cohosts/${encodeURIComponent(handle)}`, { method: "DELETE" });
export const inviteToEvent = (id: number | string, handles: string[]) =>
  request<{ invited: number; skipped: string[] }>(`/events/${id}/invites`, { method: "POST", ...json({ handles }) });
