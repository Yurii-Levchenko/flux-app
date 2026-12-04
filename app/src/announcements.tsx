// Анонси організаторів (Blast у Luma) і ряд організаторів «аватарка + ім'я».
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { locale, t } from "./i18n";
import { Avatar } from "./people";
import type { Announcement, Profile } from "./types";
import { colors, fonts, styles } from "./ui";

/** «Today, 16:42», «Wednesday, 16:42» (цей тиждень) або «Dec 3, 16:42» — за часом телефона. */
export function postedAt(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  const day =
    days <= 0
      ? t("Today")
      : days === 1
        ? t("Yesterday")
        : days < 7
          ? d.toLocaleDateString(locale(), { weekday: "long" })
          : d.toLocaleDateString(locale(), { month: "short", day: "numeric" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${time}`;
}

/** Картка анонсу: автор, час, заголовок, текст. У прев'ю текст обрізаний до кількох рядків. */
export function AnnouncementCard({ item, onPress, preview, right }: { item: Announcement; onPress?: () => void; preview?: boolean; right?: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        { gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar person={item.author} size={32} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontFamily: fonts.bold }]} numberOfLines={1}>
            {item.author.display_name}
          </Text>
          <Text style={[styles.muted, { fontSize: 13 }]}>{postedAt(item.created_at)}</Text>
        </View>
        {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null)}
      </View>
      {item.title ? <Text style={[styles.body, { fontFamily: fonts.extrabold, fontSize: 17 }]}>{item.title}</Text> : null}
      <Text style={[styles.body, { lineHeight: 22 }]} numberOfLines={preview ? 4 : undefined}>
        {item.body}
      </Text>
    </Pressable>
  );
}

/** Організатори рядом (як «Hosts» у Luma): кругла аватарка й ім'я під нею, гортається вбік. */
export function HostsRow({ hosts }: { hosts: Profile[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 2 }}>
      {hosts.map((h) => (
        <Pressable key={h.handle} onPress={() => router.push(`/user/${h.handle}`)} style={{ width: 68, alignItems: "center", gap: 6 }} accessibilityRole="button">
          <Avatar person={h} size={56} />
          <Text style={[styles.body, { fontSize: 13, textAlign: "center" }]} numberOfLines={1}>
            {h.display_name.split(" ")[0]}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
