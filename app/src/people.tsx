// Люди: аватар з ініціалами, «стос» аватарів, рядок людини.
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { apiImage, searchUsers } from "./api";
import { cityName } from "./events";
import { t, tn } from "./i18n";
import type { Chat, Profile } from "./types";
import { colors, fonts, styles } from "./ui";

const TINTS = ["#1B4284", "#C9952B", "#2F9E6E", "#6793E6", "#D0453B", "#8E5BD0", "#3E7CB1", "#B7791F"];

function tint(handle: string): string {
  let h = 0;
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

/** «@handle» і місто з іконкою мітки — замість «@handle · Kyiv». */
export function HandleLine({ handle, city, small, center }: { handle: string; city?: string | null; small?: boolean; center?: boolean }) {
  const size = small ? 13 : 15;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, justifyContent: center ? "center" : "flex-start", flexShrink: 1 }}>
      <Text style={[styles.muted, { fontSize: size, flexShrink: 1 }]} numberOfLines={1}>
        @{handle}
      </Text>
      {city ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 }}>
          <Ionicons name="location-outline" size={size - 1} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: size, flexShrink: 1 }]} numberOfLines={1}>
            {cityName(city)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Пошук колекціонерів за @ніком чи ім'ям із затримкою 300 мс. null — запит коротший за 2 символи. */
export function usePeopleSearch(query: string): Profile[] | null {
  const [results, setResults] = useState<Profile[] | null>(null);
  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => searchUsers(q).then(setResults, () => setResults([])), 300);
    return () => clearTimeout(timer);
  }, [query]);
  return results;
}

export function initials(p: Pick<Profile, "display_name" | "handle">): string {
  const words = (p.display_name || p.handle).trim().split(/\s+/);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function Avatar({ person, size = 40, ring }: { person: Pick<Profile, "display_name" | "handle">; size?: number; ring?: boolean }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint(person.handle),
        alignItems: "center",
        justifyContent: "center",
        borderWidth: ring ? 2 : 0,
        borderColor: colors.surface,
      }}
    >
      {/* На крихітних аватарках (хост у картці івенту) ініціали виходять ~7 px — нечитабельно; ім'я й так поруч. */}
      {size >= 24 && <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: size * 0.38 }}>{initials(person)}</Text>}
    </View>
  );
}

/** Кілька аватарів внахлест + підпис («Anna, Max and 12 others»). */
export function AvatarStack({ people, total, size = 26, label }: { people: Profile[]; total?: number; size?: number; label?: string }) {
  if (!people.length && !label) return null;
  const shown = people.slice(0, 4);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {shown.length > 0 && (
        <View style={{ flexDirection: "row" }}>
          {shown.map((p, i) => (
            <View key={p.handle} style={{ marginLeft: i ? -size / 3 : 0 }}>
              <Avatar person={p} size={size} ring />
            </View>
          ))}
        </View>
      )}
      {label !== undefined ? (
        <Text style={[styles.muted, { fontSize: 13, flexShrink: 1 }]} numberOfLines={1}>
          {label}
        </Text>
      ) : (
        total !== undefined &&
        total > shown.length && <Text style={[styles.muted, { fontSize: 13 }]}>+{total - shown.length}</Text>
      )}
    </View>
  );
}

export function PersonRow({ person, right, onPress, last }: { person: Profile; right?: ReactNode; onPress?: () => void; last?: boolean }) {
  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/user/${person.handle}`))}
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
        !last && { borderBottomWidth: 1, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <Avatar person={person} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { fontFamily: fonts.bold }]} numberOfLines={1}>
          {person.display_name}
        </Text>
        <HandleLine handle={person.handle} city={person.city} small />
      </View>
      {right ?? <Ionicons name="chevron-forward" size={16} color={colors.faint} />}
    </Pressable>
  );
}

/** «Anna and 3 friends are going». */
export function friendsLabel(friends: Profile[]): string | undefined {
  if (!friends.length) return undefined;
  const first = friends[0].display_name.split(" ")[0];
  if (friends.length === 1) return t("{name} is going", { name: first });
  const others = friends.length - 1;
  return tn(others, "{name} and {n} friend are going", "{name} and {n} friends are going", { name: first });
}

/** Аватарка чату: людина або дві аватарки внахлист для групи. */
export function ChatAvatar({ chat, size = 48 }: { chat: Pick<Chat, "is_group" | "members" | "title" | "avatar_url">; size?: number }) {
  const [a, b] = chat.members;
  const photo = chat.is_group ? apiImage(chat.avatar_url) : undefined;
  if (photo)
    return (
      <Image
        source={{ uri: photo }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt }}
        contentFit="cover"
        transition={150}
        accessibilityIgnoresInvertColors
      />
    );
  if (!chat.is_group || !b) return <Avatar person={a ?? { handle: "?", display_name: chat.title }} size={size} />;
  const small = Math.round(size * 0.72);
  return (
    <View style={{ width: size, height: size }}>
      <Avatar person={a} size={small} />
      <View style={{ position: "absolute", right: 0, bottom: 0, borderRadius: small, borderWidth: 2, borderColor: colors.surface }}>
        <Avatar person={b} size={small - 4} />
      </View>
    </View>
  );
}
