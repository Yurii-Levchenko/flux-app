// Дії, для яких потрібен акаунт. Замість мовчазного переходу на вхід пояснюємо, навіщо входити:
// екран входу показує банер із причиною, а після входу повертає туди, де людина була.
import { router } from "expo-router";

import { tk } from "./i18n";
import type { IconName } from "./ui";

export type AuthReason = "create_event" | "rsvp" | "friends" | "my_events" | "chats";

type ReasonInfo = { icon: IconName; title: string; text: string; next?: "/event/new" };

export const AUTH_REASONS: Record<AuthReason, ReasonInfo> = {
  create_event: {
    icon: "calendar",
    title: tk("You need an account to create events"),
    text: tk("Only signed-in collectors can host events, so guests know who's hosting and you can manage RSVPs."),
    next: "/event/new",
  },
  rsvp: {
    icon: "checkmark-circle",
    title: tk("You need an account to join events"),
    text: tk("RSVP with your account to save your spot and see which friends are going."),
  },
  friends: {
    icon: "people",
    title: tk("You need an account to add friends"),
    text: tk("Friends see what you're hunting for and trading, and you can invite each other to events."),
  },
  chats: {
    icon: "chatbubbles",
    title: tk("You need an account to chat"),
    text: tk("Message collectors to arrange trades and meetups. Chats live in your account, so they follow you to every device."),
  },
  my_events: {
    icon: "calendar",
    title: tk("You need an account to see your events"),
    text: tk("RSVPs, invites and events you host live in your account, so they follow you to every device."),
  },
};

export function authReason(value: unknown): AuthReason | null {
  return typeof value === "string" && value in AUTH_REASONS ? (value as AuthReason) : null;
}

/** Відкрити вхід (або реєстрацію) з поясненням, чому потрібен акаунт. */
export function askToSignIn(reason: AuthReason, opts: { mode?: "login" | "signup"; replace?: boolean } = {}) {
  const target = { pathname: opts.mode === "signup" ? "/signup" : "/login", params: { reason } } as const;
  if (opts.replace) router.replace(target);
  else router.push(target);
}
