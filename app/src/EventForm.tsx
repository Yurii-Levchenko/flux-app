// Форма івенту (створення й редагування): назва, категорія, обкладинка, дата/час, місто і точка на карті, деталі, видимість.
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";

import { EventCover } from "./EventCard";
import { EventsMap } from "./EventsMap";
import { CATEGORIES, CITY_PRESETS, COVERS, VISIBILITY, category, eventTz, utcToWall, wallToUtc } from "./events";
import type { Cover, EventCategory, EventDetail, EventInput, Visibility } from "./types";
import { Button, Chip, ErrorBox, SectionLabel, Segmented, colors, fonts, styles } from "./ui";

const DAYS_AHEAD = 120;
const TIMES = Array.from({ length: 34 }, (_, i) => 7 * 60 + i * 30); // 07:00 … 23:30
const DURATIONS: { value: number | null; label: string }[] = [
  { value: 60, label: "1 h" },
  { value: 120, label: "2 h" },
  { value: 180, label: "3 h" },
  { value: 240, label: "4 h" },
  { value: 480, label: "All day" },
  { value: null, label: "No end time" },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const hhmm = (m: number) => new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>{label}</SectionLabel>
      {children}
      {hint ? <Text style={[styles.muted, { fontSize: 12 }]}>{hint}</Text> : null}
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
    if (title.trim().length < 3) return setError("Give the event a name (at least 3 characters).");
    if (city.trim().length < 2) return setError("Pick a city.");
    if (!point) return setError("Tap the map to drop a pin where the event happens.");
    if (!initial && start.getTime() < Date.now()) return setError("The start time is in the past.");
    const cap = capacity.trim() ? Number(capacity) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap < 1)) return setError("Capacity must be a whole number, 1 or more.");
    const money = fee.trim() ? Number(fee.replace(",", ".")) : null;
    if (money !== null && (!Number.isFinite(money) || money < 0)) return setError("Entry fee must be a number.");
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
      setError((e as Error).message || "Couldn't save the event.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { gap: 18, paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <EventCover cover={cover} cat={cat} big style={{ height: 150, borderRadius: 22 }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {(Object.keys(COVERS) as Cover[]).map((c) => (
            <Pressable
              key={c}
              onPress={() => setCover(c)}
              accessibilityLabel={`Cover ${c}`}
              accessibilityState={{ selected: cover === c }}
              style={{ borderRadius: 17, borderWidth: 3, borderColor: cover === c ? colors.gold : "transparent" }}
            >
              <EventCover cover={c} cat={cat} size={48} />
            </Pressable>
          ))}
        </ScrollView>

        <Field label="Event name">
          <Input value={title} onChangeText={setTitle} placeholder="Friday trade night" maxLength={120} />
        </Field>

        <Field label="Type">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.map((c) => (
              <Chip key={c.value} label={c.label} active={cat === c.value} onPress={() => setCat(c.value)} />
            ))}
          </View>
        </Field>

        <Field label="Date">
          <ScrollView ref={dayRow} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
                  <Text style={{ color: fg, fontFamily: fonts.bold, fontSize: 12 }}>{d.toLocaleDateString("en-US", { weekday: "short" })}</Text>
                  <Text style={{ color: fg, fontFamily: fonts.extrabold, fontSize: 18 }}>{d.getDate()}</Text>
                  <Text style={{ color: active ? "#FFFFFF" : colors.muted, fontFamily: fonts.semibold, fontSize: 11 }}>{d.toLocaleDateString("en-US", { month: "short" })}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Field>

        <Field label="Starts at" hint={eventTz(city) ? `Local time in ${city}.` : "Your phone's time zone."}>
          <ScrollView ref={timeRow} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(TIMES.includes(time) ? TIMES : [...TIMES, time].sort((a, b) => a - b)).map((m) => (
              <View key={m} onLayout={m === time ? (e) => timeRow.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 24), animated: false }) : undefined}>
                <Chip label={hhmm(m)} active={m === time} onPress={() => setTime(m)} />
              </View>
            ))}
          </ScrollView>
        </Field>

        <Field label="Duration">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {DURATIONS.map((d) => (
              <Chip key={d.label} label={d.label} active={duration === d.value} onPress={() => setDuration(d.value)} />
            ))}
            {duration !== null && !DURATIONS.some((d) => d.value === duration) && <Chip label={`${Math.round(duration / 60)} h`} active onPress={() => undefined} />}
          </View>
        </Field>

        <Field label="City">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {cities.map((c) => (
              <Chip key={c.city} label={c.city} active={!customCity && city === c.city} onPress={() => pickCity(c)} />
            ))}
            <Chip
              label="Other city…"
              active={customCity}
              onPress={() => {
                setCustomCity(true);
                setCity("");
              }}
            />
          </View>
          {customCity && <Input value={city} onChangeText={setCity} placeholder="City name" maxLength={80} />}
        </Field>

        <Field label="Pin on the map" hint={point ? "Drag the pin or tap the map to move it." : "Pick a city, then tap the map to drop a pin."}>
          <EventsMap pins={[]} pick={seed} center={seed ?? undefined} zoom={seed ? 13 : 4} onPick={(lat, lng) => setPoint({ lat, lng })} style={{ height: 260 }} />
        </Field>

        <Field label="Venue">
          <Input value={venue} onChangeText={setVenue} placeholder="Card shop, café, hall…" maxLength={120} />
          <Input value={address} onChangeText={setAddress} placeholder="Street and number (optional)" maxLength={200} />
        </Field>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field label="Capacity">
              <Input value={capacity} onChangeText={(t) => setCapacity(t.replace(/\D/g, ""))} placeholder="No limit" keyboardType="number-pad" />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Entry fee, $">
              <Input value={fee} onChangeText={(t) => setFee(t.replace(/[^\d.,]/g, ""))} placeholder="Free" keyboardType="decimal-pad" />
            </Field>
          </View>
        </View>

        <Field label="Who can see it" hint={VISIBILITY.find((v) => v.value === visibility)?.hint}>
          <Segmented<Visibility> value={visibility} onChange={setVisibility} options={VISIBILITY.map((v) => ({ value: v.value, label: v.label, icon: v.icon }))} />
        </Field>

        <Field label="Description">
          <Input
            value={description}
            onChangeText={setDescription}
            placeholder={`What should people bring? ${category(cat).value === "tournament" ? "Format, rules, prizes…" : "Binders, trade lists, snacks…"}`}
            multiline
            maxLength={2000}
          />
        </Field>

        {error && <ErrorBox message={error} />}
        <Button title={submitTitle} icon="checkmark" onPress={submit} loading={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
