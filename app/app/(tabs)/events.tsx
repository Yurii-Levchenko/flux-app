// Events (як Luma): стрічка івентів за днями або карта з мітками, пошук, фільтри (категорії, місто), «мої» івенти, міста.
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ApiError, listCities, listEvents } from "../../src/api";
import { EventRow, EventTimeline } from "../../src/EventCard";
import { EventsMap } from "../../src/EventsMap";
import { CATEGORIES, category } from "../../src/events";
import { Sheet } from "../../src/Sheet";
import { useSession } from "../../src/supabase";
import type { CityCount, EventCategory, EventScope, EventSummary } from "../../src/types";
import { Button, Chip, EmptyState, ErrorBox, IconButton, LargeHeader, Loading, SearchField, SectionLabel, colors, fonts, styles } from "../../src/ui";

type Mode = "list" | "map";
type Filters = { city: string | null; categories: EventCategory[] };
const NONE: Filters = { city: null, categories: [] };

const SCOPES: { value: EventScope; label: string }[] = [
  { value: "all", label: "Upcoming" },
  { value: "going", label: "Going" },
  { value: "interested", label: "Interested" },
  { value: "invited", label: "Invited" },
  { value: "hosting", label: "Hosting" },
  { value: "past", label: "Past" },
];

const nActive = (f: Filters) => (f.city ? 1 : 0) + f.categories.length;

function newEvent(signedIn: boolean) {
  router.push(signedIn ? "/event/new" : "/login");
}

export default function Events() {
  const session = useSession();
  const signedIn = !!session;
  const [mode, setMode] = useState<Mode>("list");
  const [scope, setScope] = useState<EventScope>("all");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(NONE);
  const [draft, setDraft] = useState<Filters>(NONE);
  const [sheet, setSheet] = useState(false);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [cities, setCities] = useState<CityCount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  // Пошук — з невеликою паузою, щоб не смикати сервер на кожну літеру.
  useEffect(() => {
    const t = setTimeout(() => setQ(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const needsAccount = scope !== "all" && !signedIn;

  const load = useCallback(async () => {
    setError(null);
    if (needsAccount) {
      setEvents([]);
      return;
    }
    try {
      const res = await listEvents({ scope, q, city: filters.city ?? undefined, categories: filters.categories, limit: 100 });
      setEvents(res.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load events.");
    }
  }, [scope, q, filters, needsAccount]);

  useEffect(() => {
    setEvents(null);
    setSelected(null);
    load();
  }, [load]);

  // Повернулися з екрана івенту (RSVP, створення) — тихо оновлюємо.
  useFocusEffect(
    useCallback(() => {
      listCities().then(setCities, () => undefined);
      if (events !== null) load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const pins = useMemo(
    () => (events ?? []).map((e) => ({ id: e.id, lat: e.lat, lng: e.lng, color: category(e.category).color, title: e.title })),
    [events],
  );
  const picked = events?.find((e) => e.id === selected);
  const n = nActive(filters);
  const showCities = scope === "all" && !q && !filters.city && cities.length > 0;

  const controls = (
    <View style={{ gap: 12 }}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search events, venues, hosts"
        right={
          <Pressable
            onPress={() => {
              setDraft(filters);
              setSheet(true);
            }}
            hitSlop={8}
            accessibilityLabel="Filters"
          >
            <Text style={{ fontFamily: fonts.extrabold, color: colors.navy, fontSize: 14 }}>{n ? `Filters · ${n}` : "Filters"}</Text>
          </Pressable>
        }
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SCOPES.map((s) => (
          <Chip key={s.value} label={s.label} active={scope === s.value} onPress={() => setScope(s.value)} />
        ))}
      </ScrollView>
      {n > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {filters.city && <Chip label={`${filters.city} ✕`} active onPress={() => setFilters({ ...filters, city: null })} />}
          {filters.categories.map((c) => (
            <Chip key={c} label={`${category(c).label} ✕`} active onPress={() => setFilters({ ...filters, categories: filters.categories.filter((x) => x !== c) })} />
          ))}
          <Chip label="Clear all" onPress={() => setFilters(NONE)} />
        </ScrollView>
      )}
    </View>
  );

  const empty = needsAccount ? (
    <EmptyState art="search" title="Sign in to see your events" text="RSVPs, invites and events you host live in your account, so they follow you to every device.">
      <Button title="Sign in" icon="log-in-outline" onPress={() => router.push("/login")} />
      <Button title="Create account" variant="secondary" onPress={() => router.push("/signup")} />
    </EmptyState>
  ) : (
    <EmptyState
      art="search"
      title={q || n ? "No events match" : scope === "all" ? "No events yet" : `Nothing in “${SCOPES.find((s) => s.value === scope)?.label}”`}
      text={q || n ? "Try another search or remove a filter." : "Host the first one: a trade night at your local shop is a great start."}
    >
      {q || n ? (
        <Button
          title="Clear search and filters"
          variant="secondary"
          onPress={() => {
            setQuery("");
            setFilters(NONE);
          }}
        />
      ) : (
        <Button title="Create an event" icon="add" variant="gold" onPress={() => newEvent(signedIn)} />
      )}
    </EmptyState>
  );

  return (
    <View style={styles.screen}>
      <LargeHeader
        title="Events"
        right={
          <>
            <IconButton icon={mode === "list" ? "map-outline" : "list"} label={mode === "list" ? "Show map" : "Show list"} onPress={() => setMode(mode === "list" ? "map" : "list")} />
            <IconButton icon="add" dark label="Create event" onPress={() => newEvent(signedIn)} />
          </>
        }
      />

      {mode === "map" ? (
        <View style={{ flex: 1, paddingHorizontal: 16, gap: 12, paddingBottom: 110 }}>
          {controls}
          {error && <ErrorBox message={error} onRetry={load} />}
          <View style={{ flex: 1 }}>
            <EventsMap
              pins={pins}
              center={filters.city ? cities.find((c) => c.city === filters.city) : undefined}
              onPinPress={setSelected}
              onClear={() => setSelected(null)}
              style={{ flex: 1 }}
            />
            {events === null && (
              <View style={{ position: "absolute", top: 12, alignSelf: "center" }}>
                <Loading />
              </View>
            )}
            {events && events.length === 0 && (
              <View style={[styles.card, { position: "absolute", left: 12, right: 12, bottom: 12 }]}>
                <Text style={styles.muted}>{needsAccount ? "Sign in to see your events." : "No events on the map for these filters."}</Text>
              </View>
            )}
            {picked && (
              <View style={{ position: "absolute", left: 10, right: 10, bottom: 10 }}>
                <EventRow event={picked} compact />
              </View>
            )}
          </View>
          {events && events.length > 0 && !picked && (
            <Text style={[styles.muted, { textAlign: "center", fontSize: 13 }]}>
              {events.length} {events.length === 1 ? "event" : "events"} · tap a pin for details
            </Text>
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        >
          {controls}

          {showCities && (
            <>
              <Text style={[styles.h2, { marginTop: 4 }]}>Explore by city</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {cities.map((c) => (
                  <Pressable
                    key={c.city}
                    onPress={() => router.push(`/city/${encodeURIComponent(c.city)}`)}
                    style={({ pressed }) => [styles.card, { width: 118, padding: 12, gap: 8 }, pressed && { opacity: 0.85 }]}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name="business" size={18} color={colors.gold} />
                    </View>
                    <Text style={styles.h3} numberOfLines={1}>
                      {c.city}
                    </Text>
                    <Text style={[styles.muted, { fontSize: 12 }]}>
                      {c.count} {c.count === 1 ? "event" : "events"}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={[styles.h2, { marginTop: 4 }]}>Upcoming</Text>
            </>
          )}

          {error && <ErrorBox message={error} onRetry={load} />}
          {events === null && !error && <Loading label="Loading events…" />}
          {events && events.length === 0 && !error && empty}
          {events && events.length > 0 && <EventTimeline events={events} />}
        </ScrollView>
      )}

      <Sheet
        visible={sheet}
        title="Filter events"
        onClose={() => setSheet(false)}
        onReset={() => setDraft(NONE)}
        canReset={nActive(draft) > 0}
        onApply={() => setFilters(draft)}
      >
        <SectionLabel>Category</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c.value}
              label={c.label}
              active={draft.categories.includes(c.value)}
              onPress={() =>
                setDraft({
                  ...draft,
                  categories: draft.categories.includes(c.value) ? draft.categories.filter((x) => x !== c.value) : [...draft.categories, c.value],
                })
              }
            />
          ))}
        </View>
        <SectionLabel>City</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label="Anywhere" active={!draft.city} onPress={() => setDraft({ ...draft, city: null })} />
          {cities.map((c) => (
            <Chip key={c.city} label={`${c.city} · ${c.count}`} active={draft.city === c.city} onPress={() => setDraft({ ...draft, city: c.city })} />
          ))}
        </View>
        <Text style={[styles.muted, { fontSize: 12 }]}>Filters apply to both the list and the map.</Text>
      </Sheet>
    </View>
  );
}
