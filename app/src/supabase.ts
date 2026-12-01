// Клієнт Supabase Auth: реєстрація і вхід через email. Обидва значення публічні (див. api/CONTRACT.md).
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "https://ahpuzmqmkfthwzfixodj.supabase.co";
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "sb_publishable_0swG699gUrAmfka9FnF1ww_JSgGjy9S";

// Під час статичної збірки вебу (expo export) window немає — сесію тоді не зберігаємо.
const canPersist = Platform.OS !== "web" || typeof window !== "undefined";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: canPersist ? AsyncStorage : undefined,
    persistSession: canPersist,
    autoRefreshToken: canPersist,
    detectSessionInUrl: false,
  },
});

// На телефоні оновлюємо токен лише поки застосунок відкритий (рекомендація Supabase для React Native).
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Актуальний access-токен або null (вхід без реєстрації). */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Поточна сесія; undefined — ще завантажується. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
