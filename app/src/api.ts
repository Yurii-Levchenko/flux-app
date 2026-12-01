// Клієнт API Flux. Контракт — api/CONTRACT.md.
import { Platform } from "react-native";

import { getDeviceId } from "./deviceId";
import { accessToken } from "./supabase";
import type {
  GradeAdvice,
  GradeAdviceRequest,
  Me,
  PortfolioItem,
  PortfolioResponse,
  PriceResponse,
  ScanResponse,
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
      const detail = typeof body?.detail === "string" ? body.detail : "Something went wrong. Please try again.";
      const retry = Number(res.headers.get("Retry-After"));
      throw new ApiError(res.status, body?.code ?? "unknown", detail, Number.isFinite(retry) && retry > 0 ? retry : null);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === "AbortError") {
      throw new ApiError(0, "timeout", "The server is taking too long. Please try again in a moment.");
    }
    throw new ApiError(0, "network", "No connection to the server. Check your internet and try again.");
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

export async function scanCard(asset: PhotoAsset): Promise<ScanResponse> {
  const form = new FormData();
  const type = asset.mimeType ?? "image/jpeg";
  if (Platform.OS === "web") {
    // У вебі image-picker дає File або blob:/data: URL.
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    form.append("image", blob, asset.fileName ?? "card.jpg");
  } else {
    // React Native приймає {uri, name, type} як файл у FormData.
    form.append("image", { uri: asset.uri, name: asset.fileName ?? "card.jpg", type } as unknown as Blob);
  }
  return request<ScanResponse>("/scan", { method: "POST", body: form });
}

export const getPrice = (cardId: string) => request<PriceResponse>(`/price/${encodeURIComponent(cardId)}`);

export const getGradeAdvice = (data: GradeAdviceRequest) =>
  request<GradeAdvice>("/grade-advice", { method: "POST", ...json(data) });

export const getPortfolio = () => request<PortfolioResponse>("/portfolio");

export type AddOptions = { purchasePrice?: number; grade?: { company: string; grade: string } };

/** Додати картку: raw або слаб (грейдована, напр. PSA 10). */
export const addToPortfolio = (cardId: string, opts: AddOptions = {}) =>
  request<PortfolioItem>("/portfolio", {
    method: "POST",
    ...json({
      card_id: cardId,
      quantity: 1,
      condition: opts.grade ? "graded" : "raw",
      grade_company: opts.grade?.company ?? null,
      grade: opts.grade?.grade ?? null,
      purchase_price: opts.purchasePrice ?? null,
    }),
  });

export const removeFromPortfolio = (itemId: number) =>
  request<void>(`/portfolio/${itemId}`, { method: "DELETE" });

export const getMe = () => request<Me>("/me");

/** Після входу: картки, зібрані без реєстрації, переходять в акаунт. */
export const claimDevice = () => request<{ moved_items: number }>("/me/claim-device", { method: "POST" });

export const exportMyData = () => request<unknown>("/me/export");

export const deleteAccount = () => request<void>("/me", { method: "DELETE" });
