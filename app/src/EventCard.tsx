// Картки івентів у стилі Luma: стрічка, згрупована за днями, ліворуч — дата й лінія, праворуч — обкладинка.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { COVERS, category, dayLabel, feeLabel, groupByDay, timeLabel } from "./events";
import { AvatarStack, friendsLabel } from "./people";
import type { AttendeeStatus, Cover, EventCategory, EventSummary } from "./types";
import { colors, fonts, styles } from "./ui";

/** Обкладинка: два кольори з діагональною «смугою» і значком категорії. */
export function EventCover({ cover, cat, size, style, big }: { cover: Cover; cat: EventCategory; size?: number; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const [a, b] = COVERS[cover];
  const c = category(cat);
  return (
    <View style={[{ backgroundColor: a, overflow: "hidden", alignItems: "center", justifyContent: "center" }, size ? { width: size, height: size, borderRadius: 14 } : null, style]}>
      <View style={{ position: "absolute", width: "160%", height: "70%", backgroundColor: b, opacity: 0.85, transform: [{ rotate: "-28deg" }, { translateY: big ? 70 : 30 }] }} />
      <View style={{ position: "absolute", width: big ? 220 : 60, height: big ? 220 : 60, borderRadius: 200, borderWidth: big ? 18 : 6, borderColor: "rgba(255,255,255,0.18)", top: big ? -60 : -18, right: big ? -50 : -18 }} />
      <Ionicons name={c.icon} size={big ? 64 : size ? size * 0.4 : 28} color="rgba(255,255,255,0.95)" />
    </View>
  );
}

const STATUS: Partial<Record<AttendeeStatus, { label: string; color: string }>> = {
  going: { label: "Going", color: "#2F9E6E" },
  interested: { label: "Interested", color: "#C9952B" },
  invited: { label: "Invited", color: "#6793E6" },
};

export function StatusBadge({ event }: { event: EventSummary }) {
  const s = event.is_host ? { label: "Hosting", color: "#1B4284" } : event.my_status ? STATUS[event.my_status] : undefined;
  if (!s) return null;
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: s.color, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 11 }}>{s.label}</Text>
    </View>
  );
}

export function EventRow({ event, onPress, compact }: { event: EventSummary; onPress?: () => void; compact?: boolean }) {
  const friends = friendsLabel(event.friends_going);
  const full = event.capacity !== null && event.going_count >= event.capacity;
  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/event/${event.id}`))}
      style={({ pressed }) => [styles.card, { flexDirection: "row", gap: 12, padding: 14 }, pressed && { opacity: 0.85 }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.muted, { fontSize: 13, fontFamily: fonts.bold }]}>
          {compact ? `${dayLabel(event.starts_at, event.city)} · ` : ""}
          {timeLabel(event.starts_at, event.city)}
          {compact ? "" : ` · ${category(event.category).label}`}
        </Text>
        <Text style={[styles.h3, { fontSize: 17 }]} numberOfLines={2}>
          {event.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Ionicons name="person-circle-outline" size={15} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: 13, flexShrink: 1 }]} numberOfLines={1}>
            By {event.host.display_name}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Ionicons name="location-outline" size={15} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: 13, flexShrink: 1 }]} numberOfLines={1}>
            {[event.venue, event.city].filter(Boolean).join(", ")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
          <StatusBadge event={event} />
          {full && !event.my_status && <Text style={{ color: colors.down, fontFamily: fonts.extrabold, fontSize: 12 }}>Full</Text>}
          <Text style={[styles.muted, { fontSize: 12 }]}>
            {event.going_count} going · {feeLabel(event.entry_fee)}
          </Text>
        </View>
        {friends && <AvatarStack people={event.friends_going} size={20} label={friends} />}
      </View>
      <EventCover cover={event.cover} cat={event.category} size={compact ? 72 : 88} />
    </Pressable>
  );
}

/** Стрічка: «Sat, Dec 12 · Saturday» + картки цього дня, з вертикальною пунктирною лінією як у Luma. */
export function EventTimeline({ events }: { events: EventSummary[] }) {
  return (
    <View style={{ gap: 18 }}>
      {groupByDay(events).map((g) => (
        <View key={g.key} style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ width: 14, alignItems: "center", paddingTop: 6 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.faint }} />
            <View style={{ flex: 1, width: 0, borderLeftWidth: 1.5, borderStyle: "dashed", borderColor: colors.border, marginTop: 4 }} />
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            <Text style={styles.h3}>
              {g.label} <Text style={[styles.muted, { fontFamily: fonts.semibold }]}>{g.label.startsWith("To") ? g.weekday : ""}</Text>
            </Text>
            {g.items.map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
