// Івенти в стилі Luma: рядки без рамок, розділені лініями; ліворуч обкладинка з бейджем статусу,
// праворуч хост, назва, час (з часовим поясом міста) і місце. Стрічка згрупована за днями: «Tomorrow / Thursday».
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { COVERS, capacityState, category, cityName, groupByDay, timeLabel, tzAbbr, whenShort } from "./events";
import { t, tk } from "./i18n";
import { Avatar, AvatarStack, friendsLabel } from "./people";
import type { AttendeeStatus, Cover, EventCategory, EventSummary } from "./types";
import { colors, fonts, isDark, styles } from "./ui";

/** Розмите кольорове сяйво з кольорів обкладинки позаду шапки (як фон сторінки івенту в Luma).
 *  Кладеться першим дитиною у вміст ScrollView — прокручується разом зі сторінкою. */
export function CoverGlow({ cover }: { cover: Cover }) {
  const [a, b] = COVERS[cover];
  const web = Platform.OS === "web";
  const blur = web ? ({ filter: "blur(70px)" } as ViewStyle) : null;
  const k = isDark ? 1 : 0.6;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: -120, left: -60, right: -60, height: 620, overflow: "hidden" }}>
      <View style={[{ position: "absolute", width: 420, height: 420, borderRadius: 210, backgroundColor: a, opacity: (web ? 0.45 : 0.16) * k, top: 40, left: -40 }, blur]} />
      <View style={[{ position: "absolute", width: 360, height: 360, borderRadius: 180, backgroundColor: b, opacity: (web ? 0.35 : 0.12) * k, top: 160, right: -60 }, blur]} />
    </View>
  );
}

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

const STATUS: Partial<Record<AttendeeStatus | "host", { label: string; color: string }>> = {
  host: { label: tk("Hosting"), color: "#1B4284" },
  going: { label: tk("Going"), color: "#2F9E6E" },
  interested: { label: tk("Interested"), color: "#C9952B" },
  invited: { label: tk("Invited"), color: "#6B4FD0" },
};

function statusOf(e: EventSummary) {
  return e.is_host ? STATUS.host : e.my_status ? STATUS[e.my_status] : undefined;
}

/** Обкладинка з бейджем статусу поверх нижнього краю (як «Invited» / «Going» у Luma). */
function Thumb({ event, size }: { event: EventSummary; size: number }) {
  const s = statusOf(event);
  return (
    <View style={{ width: size, height: size }}>
      <EventCover cover={event.cover} cat={event.category} size={size} />
      {s && (
        <View
          style={{
            position: "absolute",
            bottom: 5,
            alignSelf: "center",
            backgroundColor: s.color,
            borderRadius: 9,
            paddingHorizontal: 6,
            paddingVertical: 2,
            maxWidth: size - 4,
            borderWidth: 1.5,
            borderColor: "rgba(255,255,255,0.85)",
          }}
        >
          <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 10 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {t(s.label)}
          </Text>
        </View>
      )}
    </View>
  );
}

function Meta({ icon, text }: { icon: "time-outline" | "location-outline"; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <Ionicons name={icon} size={15} color={colors.muted} />
      <Text style={[styles.muted, { fontSize: 14, flexShrink: 1 }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

/**
 * Рядок івенту. variant:
 * - "day" — у стрічці за днями: «6:00 PM CET»;
 * - "mine" — у «Your Events», пошуку і на карті: «Tomorrow, 6:00 PM».
 */
export function EventRow({ event, onPress, variant = "day", last }: { event: EventSummary; onPress?: () => void; variant?: "day" | "mine"; last?: boolean }) {
  const cap = capacityState(event);
  const friends = friendsLabel(event.friends_going);
  const tz = tzAbbr(event.starts_at, event.city);
  const when = variant === "mine" ? whenShort(event) : `${timeLabel(event.starts_at, event.city)}${tz ? ` ${tz}` : ""}`;
  return (
    <Pressable
      onPress={onPress ?? (() => router.push(`/event/${event.id}`))}
      style={({ pressed }) => [
        { flexDirection: "row", gap: 14, paddingVertical: 14 },
        !last && { borderBottomWidth: 1, borderBottomColor: colors.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Thumb event={event} size={80} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Avatar person={event.host} size={18} />
          <Text style={[styles.muted, { fontSize: 13, flex: 1 }]} numberOfLines={1}>
            {event.host.display_name}
          </Text>
          {cap && (
            <View style={{ backgroundColor: cap === "full" ? colors.dangerSoft : colors.creamSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
              <Text style={{ color: cap === "full" ? colors.down : colors.goldDark, fontFamily: fonts.bold, fontSize: 11 }}>{cap === "full" ? t("Full") : t("Near capacity")}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.h3, { fontSize: 17, lineHeight: 22 }]} numberOfLines={2}>
          {event.title}
        </Text>
        <Meta icon="time-outline" text={when} />
        <Meta icon="location-outline" text={event.venue ? `${event.venue}, ${cityName(event.city)}` : cityName(event.city)} />
        {friends && <AvatarStack people={event.friends_going} size={18} label={friends} />}
      </View>
    </Pressable>
  );
}

/** Список рядків без рамок (для «Your Events» і результатів пошуку). */
export function EventList({ events, variant }: { events: EventSummary[]; variant?: "day" | "mine" }) {
  return (
    <View>
      {events.map((e, i) => (
        <EventRow key={e.id} event={e} variant={variant} last={i === events.length - 1} />
      ))}
    </View>
  );
}

/** Стрічка за днями: заголовок «Tomorrow / Thursday» або «Dec 12 / Saturday». */
export function EventTimeline({ events }: { events: EventSummary[] }) {
  return (
    <View style={{ gap: 14 }}>
      {groupByDay(events).map((g) => (
        <View key={g.key}>
          <Text style={[styles.h3, { fontSize: 17 }]}>
            {g.title}
            <Text style={{ color: colors.faint, fontFamily: fonts.semibold }}> / {g.weekday}</Text>
          </Text>
          <EventList events={g.items} />
        </View>
      ))}
    </View>
  );
}
