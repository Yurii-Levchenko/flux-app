// Непрочитані чати для значка: спільний стан зі слухачами. Оновлюється опитуванням, поки людина в акаунті.
import { useEffect, useState } from "react";

import { getUnreadChats } from "./api";
import { useSession } from "./supabase";

let unread = 0;
const listeners = new Set<(n: number) => void>();

export function setUnreadChats(n: number): void {
  if (n === unread) return;
  unread = n;
  listeners.forEach((l) => l(n));
}

export function refreshUnreadChats(): void {
  getUnreadChats().then((r) => setUnreadChats(r.unread), () => undefined);
}

const POLL_MS = 30_000;

/** Скільки непрочитаних; 0 без акаунта. */
export function useUnreadChats(): number {
  const session = useSession();
  const [n, setN] = useState(unread);
  useEffect(() => {
    listeners.add(setN);
    return () => {
      listeners.delete(setN);
    };
  }, []);
  useEffect(() => {
    if (!session) {
      setUnreadChats(0);
      return;
    }
    refreshUnreadChats();
    const timer = setInterval(refreshUnreadChats, POLL_MS);
    return () => clearInterval(timer);
  }, [session]);
  return session ? n : 0;
}

/** «12:40», «Mon», «Dec 3» — коротко для списку чатів. */
export function shortTime(iso: string, locale: string): string {
  const d = new Date(iso);
  const days = (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000;
  if (days <= 0) return d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  if (days < 7) return d.toLocaleDateString(locale, { weekday: "short" });
  return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
}
