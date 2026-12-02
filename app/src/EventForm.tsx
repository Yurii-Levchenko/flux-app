// Форма івенту в стилі Luma Create Event: велика обкладинка, назва, картка Start/End, рядки, що розгортаються
// (локація з картою, опис, тип), секції Ticketing і Options, кнопка внизу.
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";

import { CoverGlow, EventCover } from "./EventCard";
import { EventsMap } from "./EventsMap";
import { CATEGORIES, CITY_PRESETS, COVERS, VISIBILITY, category, cityName, feeLabel, tzAbbr, utcToWall, wallToUtc } from "./events";
import { locale, t, tk } from "./i18n";
import type { Cover, EventCategory, EventDetail, EventInput, Visibility } from "./types";
import { Button, Chip, ErrorBox, Segmented, colors, fonts, styles, type IconName } from "./ui";

const DAYS_AHEAD = 120;
const TIMES = Array.from({ length: 34 }, (_, i) => 7 * 60 + i * 30); // 07:00 … 23:30
const DURATIONS: { value: number | null; label: string }[] = [
  { value: 60, label: tk("1 h") },
  { value: 120, label: tk("2 h") },
  { value: 180, label: tk("3 h") },
  { value: 240, label: tk("4 h") },
  { value: 480, label: tk("All day") },
  { value: null, label: tk("No end time") },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const hhmm = (m: number) => new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });

type Open = "date" | "time" | "end" | "location" | "description" | "category" | "price" | "visibility" | "capacity";

const nextCover = (c: Cover): Cover => {
  const all = Object.keys(COVERS) as Cover[];
  return all[(all.indexOf(c) + 1) % all.length];
};

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: active }}
      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: active ? colors.hero : colors.surfaceAlt }}
    >
      <Text style={{ color: active ? "#FFFFFF" : colors.text, fontFamily: fonts.bold, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

/** Рядок, що розгортається на місці (у Luma це окремі екрани; тут — без зайвих переходів). */
function ExpandRow({
  icon,
  iconColor,
  label,
  sub,
  value,
  placeholder,
  open,
  onPress,
  last,
  children,
}: {
  icon: IconName;
  iconColor?: string;
  label: string;
  sub?: string;
  value?: string;
  placeholder?: boolean;
  open: boolean;
  onPress: () => void;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={!last && { borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }, pressed && { backgroundColor: colors.surfaceAlt }]}
      >
        <Ionicons name={icon} size={20} color={iconColor ?? colors.muted} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontFamily: fonts.semibold, color: placeholder ? colors.muted : colors.text }]} numberOfLines={1}>
            {label}
          </Text>
          {sub ? (
            <Text style={[styles.muted, { fontSize: 13 }]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {value ? <Text style={[styles.muted, { fontFamily: fonts.semibold }]}>{value}</Text> : null}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.faint} />
      </Pressable>
      {open && <View style={{ gap: 10, paddingHorizontal: 14, paddingBottom: 14 }}>{children}</View>}
    </View>
  );
}

function Input(props: ComponentProps<typeof TextInput>) {
  return <TextInput placeholderTextColor={colors.faint} {...props} style={[styles.input, props.multiline && { minHeight: 110, textAlignVertical: "top" }, props.style]} />;
}

export function EventForm({
  initial,
  knownCities,
  submitTitle,
  onSubmit,
}: {
  initial?: EventDetail;
  knownCities: { city: string; lat: number; lng: number }[];
  submitTitle: string;
  onSubmit: (data: EventInput) => Promise<void>;
}) {
  const now = new Date();
  // Дата й час у формі — місцеві для міста івенту (як у Luma), а не для телефона.
  const wall = initial ? utcToWall(initial.starts_at, initial.city) : { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() + 7, minutes: 18 * 60 };
  const [title, setTitle] = useState(initial?.title ?? "");
  const [cat, setCat] = useState<EventCategory>(initial?.category ?? "trade_night");
  const [cover, setCover] = useState<Cover>(initial?.cover ?? "navy");
  const [day, setDay] = useState(startOfDay(new Date(wall.y, wall.m, wall.d)));
  const [time, setTime] = useState(wall.minutes);
  const [duration, setDuration] = useState<number | null>(
    initial ? (initial.ends_at ? Math.round((new Date(initial.ends_at).getTime() - new Date(initial.starts_at).getTime()) / 60000) : null) : 180,
  );
  const cities = useMemo(() => {
    const all: { city: string; lat: number; lng: number }[] = [...CITY_PRESETS];
    knownCities.forEach((c) => !all.some((p) => p.city.toLowerCase() === c.city.toLowerCase()) && all.push(c));
    return all;
  }, [knownCities]);
  const [city, setCity] = useState(initial?.city ?? "");
  const [customCity, setCustomCity] = useState(initial ? !cities.some((c) => c.city === initial.city) : false);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(initial ? { lat: initial.lat, lng: initial.lng } : null);
  // Звідки стартує карта; змінюється лише коли обрали інше місто (тоді мітка переставляється в центр міста).
  const [seed, setSeed] = useState<{ lat: number; lng: number } | null>(initial ? { lat: initial.lat, lng: initial.lng } : null);
  const [venue, setVenue] = useState(initial?.venue ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [capacity, setCapacity] = useState(initial?.capacity ? String(initial.capacity) : "");
  const [fee, setFee] = useState(initial?.entry_fee ? String(initial.entry_fee) : "");
  const [visibility, setVisibility] = useState<Visibility>(initial?.visibility ?? "public");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<Open | null>(initial ? null : "location");
  // Стрічки дат і часу одразу прокручуються до вибраного значення (за замовчуванням — через тиждень, 18:00).
  const dayRow = useRef<ScrollViewInstance>(null);
  const timeRow = useRef<ScrollViewInstance>(null);

  const days = useMemo(() => {
    const list = Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
    if (!list.some((d) => d.getTime() === day.getTime())) list.unshift(day);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickCity(c: { city: string; lat: number; lng: number }) {
    setCity(c.city);
    setCustomCity(false);
    setSeed({ lat: c.lat, lng: c.lng });
    setPoint({ lat: c.lat, lng: c.lng });
  }

  async function submit() {
    setError(null);
    const start = wallToUtc(day.getFullYear(), day.getMonth(), day.getDate(), time, city);
    if (title.trim().length < 3) return setError(t("Give the event a name (at least 3 characters)."));
    if (city.trim().length < 2) {
      setOpen("location");
      return setError(t("Pick a city."));
    }
    if (!point) {
      setOpen("location");
      return setError(t("Tap the map to drop a pin where the event happens."));
    }
    if (!initial && start.getTime() < Date.now()) return setError(t("The start time is in the past."));
    const cap = capacity.trim() ? Number(capacity) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap < 1)) return setError(t("Capacity must be a whole number, 1 or more."));
    const money = fee.trim() ? Number(fee.replace(",", ".")) : null;
    if (money !== null && (!Number.isFinite(money) || money < 0)) return setError(t("Entry fee must be a number."));
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        category: cat,
        starts_at: start.toISOString(),
        ends_at: duration ? new Date(start.getTime() + duration * 60000).toISOString() : null,
        city: city.trim(),
        venue: venue.trim() || null,
        address: address.trim() || null,
        lat: point.lat,
        lng: point.lng,
        capacity: cap,
        entry_fee: money || null,
        visibility,
        cover,
      });
    } catch (e) {
      setError((e as Error).message || t("Couldn't save the event."));
    } finally {
      setSaving(false);
    }
  }

  const startIso = wallToUtc(day.getFullYear(), day.getMonth(), day.getDate(), time, city).toISOString();
  const tz = tzAbbr(startIso, city);
  const endMin = duration !== null ? time + duration : null;
  const endLabel = endMin === null ? t("No end time") : endMin >= 1440 ? t("{time} +1 day", { time: hhmm(endMin % 1440) }) : hhmm(endMin);
  const durPreset = DURATIONS.find((d) => d.value === duration);
  const durLabel = duration === null ? "" : durPreset ? t(durPreset.label) : t("{n} h", { n: Math.round(duration / 60) });
  const feeNum = Number(fee.replace(",", "."));
  const feeValue = !fee.trim() ? t("Free") : Number.isFinite(feeNum) ? feeLabel(feeNum) : fee;
  const vis = VISIBILITY.find((v) => v.value === visibility);
  const cat0 = category(cat);
  const toggle = (k: Open) => setOpen((o) => (o === k ? null : k));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, { gap: 16, paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
          <CoverGlow cover={cover} />
          <View style={{ alignItems: "center", gap: 12 }}>
            <View>
              <EventCover cover={cover} cat={cat} big style={{ width: 220, height: 220, borderRadius: 24 }} />
              <Pressable
                onPress={() => setCover(nextCover(cover))}
                accessibilityLabel={t("Change cover")}
                style={{ position: "absolute", right: 10, bottom: 10, width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center" }}
              >
                <Ionicons name="image-outline" size={18} color="#122F5F" />
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(Object.keys(COVERS) as Cover[]).map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setCover(c)}
                  accessibilityLabel={t("Cover {name}", { name: c })}
                  accessibilityState={{ selected: cover === c }}
                  style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: cover === c ? colors.text : "transparent", padding: 2 }}
                >
                  <View style={{ flex: 1, borderRadius: 13, backgroundColor: COVERS[c][0], overflow: "hidden" }}>
                    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "50%", backgroundColor: COVERS[c][1] }} />
                  </View>
                </Pressable>
              ))}
            </View>
          </View>

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("Event Name")}
            placeholderTextColor={colors.faint}
            maxLength={120}
            multiline={Platform.OS !== "web"}
            style={{ color: colors.text, fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36, paddingVertical: 4 }}
          />

          {/* Start / End з пунктирною «стрічкою часу» */}
          <View style={styles.listGroup}>
            <View style={{ flexDirection: "row", padding: 14, paddingBottom: open === "date" || open === "time" || open === "end" ? 10 : 14 }}>
              <View style={{ width: 22, alignItems: "center", paddingTop: 12, paddingBottom: 12 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.text }} />
                <View style={{ flex: 1, borderLeftWidth: 1.5, borderStyle: "dashed", borderColor: colors.faint, marginVertical: 4 }} />
                <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: colors.text }} />
              </View>
              <View style={{ flex: 1, gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[styles.body, { flex: 1, fontFamily: fonts.semibold }]}>{t("Start")}</Text>
                  <Pill label={day.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" })} active={open === "date"} onPress={() => toggle("date")} />
                  <Pill label={hhmm(time)} active={open === "time"} onPress={() => toggle("time")} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[styles.body, { flex: 1, fontFamily: fonts.semibold }]}>{t("End")}</Text>
                  {durLabel ? <Text style={[styles.muted, { fontSize: 13 }]}>{durLabel}</Text> : null}
                  <Pill label={endLabel} active={open === "end"} onPress={() => toggle("end")} />
                </View>
              </View>
            </View>
            {open === "date" && (
              <ScrollView ref={dayRow} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingBottom: 14 }}>
                {days.map((d) => {
                  const active = d.getTime() === day.getTime();
                  const fg = active ? "#FFFFFF" : colors.text;
                  return (
                    <Pressable
                      key={d.getTime()}
                      onPress={() => setDay(d)}
                      accessibilityState={{ selected: active }}
                      onLayout={active ? (e) => dayRow.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 24), animated: false }) : undefined}
                      style={[styles.chip, { alignItems: "center", minWidth: 58, paddingVertical: 8 }, active && { backgroundColor: colors.hero, borderColor: colors.hero }]}
                    >
                      <Text style={{ color: fg, fontFamily: fonts.bold, fontSize: 12 }}>{d.toLocaleDateString(locale(), { weekday: "short" })}</Text>
                      <Text style={{ color: fg, fontFamily: fonts.extrabold, fontSize: 18 }}>{d.getDate()}</Text>
                      <Text style={{ color: active ? "#FFFFFF" : colors.muted, fontFamily: fonts.semibold, fontSize: 11 }}>{d.toLocaleDateString(locale(), { month: "short" })}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            {open === "time" && (
              <ScrollView ref={timeRow} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingBottom: 14 }}>
                {(TIMES.includes(time) ? TIMES : [...TIMES, time].sort((a, b) => a - b)).map((m) => (
                  <View key={m} onLayout={m === time ? (e) => timeRow.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 24), animated: false }) : undefined}>
                    <Chip label={hhmm(m)} active={m === time} onPress={() => setTime(m)} />
                  </View>
                ))}
              </ScrollView>
            )}
            {open === "end" && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 14, paddingBottom: 14 }}>
                {DURATIONS.map((d) => (
                  <Chip key={d.label} label={t(d.label)} active={duration === d.value} onPress={() => setDuration(d.value)} />
                ))}
              </View>
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Ionicons name="globe-outline" size={16} color={colors.muted} />
              <Text style={[styles.muted, { fontSize: 13, flex: 1 }]}>{city && tz ? t("{tz} · local time in {city}", { tz, city: cityName(city) }) : t("Times are local to the event's city")}</Text>
            </View>
          </View>

          <View style={styles.listGroup}>
            <ExpandRow
              icon="location-outline"
              label={venue.trim() || (city ? cityName(city) : t("Choose Location"))}
              sub={
                !city
                  ? t("City, pin on the map, venue")
                  : !point
                    ? t("Tap the map to drop a pin")
                    : venue.trim()
                      ? [address.trim(), cityName(city)].filter(Boolean).join(", ")
                      : t("Pin is set · add the venue name")
              }
              placeholder={!city}
              open={open === "location"}
              onPress={() => toggle("location")}
            >
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {cities.map((c) => (
                  <Chip key={c.city} label={cityName(c.city)} active={!customCity && city === c.city} onPress={() => pickCity(c)} />
                ))}
                <Chip
                  label={t("Other city…")}
                  active={customCity}
                  onPress={() => {
                    setCustomCity(true);
                    setCity("");
                  }}
                />
              </View>
              {customCity && <Input value={city} onChangeText={setCity} placeholder={t("City name")} maxLength={80} />}
              <EventsMap pins={[]} pick={seed} center={seed ?? undefined} zoom={seed ? 13 : 4} onPick={(lat, lng) => setPoint({ lat, lng })} style={{ height: 220 }} />
              <Text style={[styles.muted, { fontSize: 12 }]}>{point ? t("Drag the pin or tap the map to move it.") : t("Pick a city, then tap the map to drop a pin.")}</Text>
              <Input value={venue} onChangeText={setVenue} placeholder={t("Venue: card shop, café, hall…")} maxLength={120} />
              <Input value={address} onChangeText={setAddress} placeholder={t("Street and number (optional)")} maxLength={200} />
            </ExpandRow>
            <ExpandRow
              icon="document-text-outline"
              label={description.trim() ? description.trim().split("\n")[0] : t("Add Description")}
              placeholder={!description.trim()}
              open={open === "description"}
              onPress={() => toggle("description")}
            >
              <Input
                value={description}
                onChangeText={setDescription}
                placeholder={t("What should people bring? {hint}", { hint: cat === "tournament" ? t("Format, rules, prizes…") : t("Binders, trade lists, snacks…") })}
                multiline
                maxLength={2000}
              />
            </ExpandRow>
            <ExpandRow icon={cat0.icon} iconColor={cat0.color} label={t(cat0.label)} sub={t("Event type")} open={open === "category"} onPress={() => toggle("category")} last>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {CATEGORIES.map((c) => (
                  <Chip key={c.value} label={t(c.label)} active={cat === c.value} onPress={() => setCat(c.value)} />
                ))}
              </View>
            </ExpandRow>
          </View>

          <Text style={[styles.muted, { fontFamily: fonts.semibold, marginBottom: -6 }]}>{t("Ticketing")}</Text>
          <View style={styles.listGroup}>
            <ExpandRow icon="ticket-outline" label={t("Ticket Price")} value={feeValue} open={open === "price"} onPress={() => toggle("price")} last>
              <Input value={fee} onChangeText={(v) => setFee(v.replace(/[^\d.,]/g, ""))} placeholder={t("Free")} keyboardType="decimal-pad" />
              <Text style={[styles.muted, { fontSize: 12 }]}>{t("Guests pay at the venue. Leave empty for a free event.")}</Text>
            </ExpandRow>
          </View>

          <Text style={[styles.muted, { fontFamily: fonts.semibold, marginBottom: -6 }]}>{t("Options")}</Text>
          <View style={styles.listGroup}>
            <ExpandRow icon={vis?.icon ?? "globe-outline"} label={t("Visibility")} value={vis ? t(vis.label) : undefined} open={open === "visibility"} onPress={() => toggle("visibility")}>
              <Segmented<Visibility> value={visibility} onChange={setVisibility} options={VISIBILITY.map((v) => ({ value: v.value, label: t(v.label), icon: v.icon }))} />
              <Text style={[styles.muted, { fontSize: 12 }]}>{vis ? t(vis.hint) : null}</Text>
            </ExpandRow>
            <ExpandRow icon="people-outline" label={t("Capacity")} value={capacity.trim() ? capacity : t("Unlimited")} open={open === "capacity"} onPress={() => toggle("capacity")} last>
              <Input value={capacity} onChangeText={(v) => setCapacity(v.replace(/\D/g, ""))} placeholder={t("No limit")} keyboardType="number-pad" />
              <Text style={[styles.muted, { fontSize: 12 }]}>{t("When it fills up, registration closes.")}</Text>
            </ExpandRow>
          </View>

          {error && <ErrorBox message={error} />}
          <Button title={submitTitle} onPress={submit} loading={saving} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
