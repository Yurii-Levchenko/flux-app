// Events (референс — Luma Discover): «Your Events», категорії, міста, «Picked for You / Around the World» за днями;
// карта з мітками; пошук відкривається значком; фільтри (категорія, місто) діють і на список, і на карту.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { askToSignIn } from "../../src/authGate";
import { useUnreadChats } from "../../src/chats";
import { ApiError, getMyProfile, listCities, listEvents } from "../../src/api";
import { CategoryChips, CityCards, SectionHeader } from "../../src/Discover";
import { EventList, EventRow, EventTimeline } from "../../src/EventCard";
import { EventsMap } from "../../src/EventsMap";
import { CATEGORIES, category, cityName, pickForYou } from "../../src/events";
import { t, tn } from "../../src/i18n";
import { FilterButton } from "../../src/CardFilters";
import { Sheet } from "../../src/Sheet";
import { useSession } from "../../src/supabase";
import type { CityCount, EventCategory, EventScope, EventSummary } from "../../src/types";
import { Button, Chip, EmptyState, ErrorBox, IconButton, LargeHeader, Loading, SearchField, SectionLabel, colors, fonts, styles } from "../../src/ui";

type Mode = "list" | "map";
type Filters = { city: string | null; categories: EventCategory[] };
const NONE: Filters = { city: null, categories: [] };
const MINE: EventScope[] = ["going", "invited", "hosting", "interested"];

const nActive = (f: Filters) => (f.city ? 1 : 0) + f.categories.length;

// Без акаунта — на вхід із поясненням «Увійди, щоб створити подію»; після входу одразу відкриється форма.
function newEvent(signedIn: boolean) {
  if (signedIn) router.push("/event/new");
  else askToSignIn("create_event");
}

/** Мої майбутні івенти (іду, запрошений, хост, цікаво) — одним списком за часом. */
async function loadMine(): Promise<EventSummary[]> {
  const lists = await Promise.all(MINE.map((scope) => listEvents({ scope, limit: 10 }).then((r) => r.items)));
  const byId = new Map<number, EventSummary>();
  lists.flat().forEach((e) => byId.set(e.id, e));
  return [...byId.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export default function Events() {
  const session = useSession();
  const unreadChats = useUnreadChats();
  const signedIn = !!session;
  const [mode, setMode] = useState<Mode>("list");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(NONE);
  const [draft, setDraft] = useState<Filters>(NONE);
  const [sheet, setSheet] = useState(false);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [mine, setMine] = useState<EventSummary[]>([]);
  const [cities, setCities] = useState<CityCount[]>([]);
  const [myCity, setMyCity] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  // Пошук — з невеликою паузою, щоб не смикати сервер на кожну літеру.
  useEffect(() => {
    const timer = setTimeout(() => setQ(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await listEvents({ q, city: filters.city ?? undefined, categories: filters.categories, limit: 100 });
      setEvents(res.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Couldn't load events."));
    }
  }, [q, filters]);

  useEffect(() => {
    setEvents(null);
    setSelected(null);
    load();
  }, [load]);

  // Повернулися з екрана івенту (RSVP, створення) — тихо оновлюємо.
  useFocusEffect(
    useCallback(() => {
      listCities().then(setCities, () => undefined);
      if (signedIn) {
        loadMine().then(setMine, () => undefined);
        getMyProfile().then((p) => setMyCity(p.city), () => undefined);
      } else {
        setMine([]);
        setMyCity(null);
      }
      if (events !== null) load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, signedIn]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), signedIn ? loadMine().then(setMine, () => undefined) : null]);
    setRefreshing(false);
  };

  const pins = useMemo(
    () => (events ?? []).map((e) => ({ id: e.id, lat: e.lat, lng: e.lng, color: category(e.category).color, title: e.title })),
    [events],
  );
  const picked = events?.find((e) => e.id === selected);
  // «Picked for You» — окрема секція над «Around the World»; решта івентів іде в «Around the World».
  const forYou = useMemo(
    () => pickForYou(events ?? [], { city: myCity, myCategories: mine.map((e) => e.category) }),
    [events, myCity, mine],
  );
  const rest = useMemo(() => {
    const ids = new Set(forYou.picked.map((e) => e.id));
    return (events ?? []).filter((e) => !ids.has(e.id));
  }, [events, forYou]);
  const n = nActive(filters);
  const browsing = !q && n === 0;

  const toggleCategory = (c: EventCategory) =>
    setFilters((f) => ({ ...f, categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] }));

  function clearAll() {
    setQuery("");
    setFilters(NONE);
    setSearchOpen(false);
  }

  const controls = (searchOpen || n > 0) && (
    <View style={{ gap: 10 }}>
      {searchOpen && (
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t("Search events, venues, hosts")}
          autoFocus
          right={
            <FilterButton
              count={n}
              onPress={() => {
                setDraft(filters);
                setSheet(true);
              }}
            />
          }
        />
      )}
      {n > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {filters.city && <Chip label={`${cityName(filters.city)} ✕`} active onPress={() => setFilters({ ...filters, city: null })} />}
          {filters.categories.map((c) => (
            <Chip key={c} label={`${t(category(c).label)} ✕`} active onPress={() => toggleCategory(c)} />
          ))}
          {!searchOpen && (
            <Chip
              label={t("More filters")}
              onPress={() => {
                setDraft(filters);
                setSheet(true);
              }}
            />
          )}
          <Chip label={t("Clear all")} onPress={clearAll} />
        </ScrollView>
      )}
    </View>
  );

  const empty = (
    <EmptyState
      art="search"
      title={browsing ? t("No events yet") : t("No events match")}
      text={browsing ? t("Host the first one: a trade night at your local shop is a great start.") : t("Try another search or remove a filter.")}
    >
      {browsing ? (
        <Button title={t("Create an event")} icon="add" variant="gold" onPress={() => newEvent(signedIn)} />
      ) : (
        <Button title={t("Clear search and filters")} variant="secondary" onPress={clearAll} />
      )}
    </EmptyState>
  );

  return (
    <View style={styles.screen}>
      <LargeHeader
        title={t("Events")}
        right={
          <>
            <IconButton icon={mode === "list" ? "map-outline" : "list"} label={mode === "list" ? t("Show map") : t("Show list")} onPress={() => setMode(mode === "list" ? "map" : "list")} />
            <IconButton
              icon={searchOpen ? "close" : "search"}
              label={searchOpen ? t("Close search") : t("Search events")}
              onPress={() => {
                if (searchOpen) setQuery("");
                setSearchOpen(!searchOpen);
              }}
            />
            {/* Чати — тут же: на івентах домовляються про обмін і зустріч */}
            <IconButton icon="chatbubbles-outline" label={t("Chats")} badge={unreadChats > 0} onPress={() => router.push("/chats")} />
            <IconButton icon="add" dark label={t("Create event")} onPress={() => newEvent(signedIn)} />
          </>
        }
      />

      {mode === "map" ? (
        <View style={{ flex: 1, paddingHorizontal: 16, gap: 12, paddingBottom: 136 }}>
          {controls}
          {browsing && <CategoryChips active={filters.categories} onToggle={toggleCategory} />}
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
                <Text style={styles.muted}>{t("No events on the map for these filters.")}</Text>
              </View>
            )}
            {picked && (
              <View style={[styles.card, { position: "absolute", left: 10, right: 10, bottom: 10, paddingVertical: 0 }]}>
                <EventRow event={picked} variant="mine" last />
              </View>
            )}
          </View>
          {events && events.length > 0 && !picked && (
            <Text style={[styles.muted, { textAlign: "center", fontSize: 13 }]}>
              {tn(events.length, "{n} event · tap a pin for details", "{n} events · tap a pin for details")}
            </Text>
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { gap: 12 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        >
          {controls}
          {error && <ErrorBox message={error} onRetry={load} />}

          {browsing && (
            <>
              {mine.length > 0 && (
                <>
                  <SectionHeader title={t("Your Events")} onSeeAll={() => router.push("/my-events")} />
                  <EventList events={mine.slice(0, 3)} variant="mine" />
                </>
              )}
              <SectionHeader title={t("Browse by Category")} />
              <CategoryChips active={filters.categories} onToggle={toggleCategory} />
              {cities.length > 0 && (
                <>
                  <SectionHeader title={t("Cities")} onSeeAll={() => router.push("/cities")} />
                  <CityCards cities={cities} />
                </>
              )}
              {forYou.picked.length > 0 && (
                <>
                  <SectionHeader title={t("Picked for You")} subtitle={forYou.reason} />
                  <EventList events={forYou.picked} variant="mine" />
                </>
              )}
              {rest.length > 0 && <SectionHeader title={t("Around the World")} />}
            </>
          )}

          {!browsing && events && events.length > 0 && (
            <Text style={styles.muted}>
              {filters.city
                ? tn(events.length, "{n} event in {city}", "{n} events in {city}", { city: cityName(filters.city) })
                : tn(events.length, "{n} event", "{n} events")}
            </Text>
          )}
          {events === null && !error && <Loading label={t("Loading events…")} />}
          {events && events.length === 0 && !error && empty}
          {events && events.length > 0 && <EventTimeline events={browsing ? rest : events} />}
        </ScrollView>
      )}

      <Sheet
        visible={sheet}
        title={t("Filter events")}
        onClose={() => setSheet(false)}
        onReset={() => setDraft(NONE)}
        canReset={nActive(draft) > 0}
        onApply={() => setFilters(draft)}
      >
        <SectionLabel>{t("Category")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c.value}
              label={t(c.label)}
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
        <SectionLabel>{t("City")}</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={t("Anywhere")} active={!draft.city} onPress={() => setDraft({ ...draft, city: null })} />
          {cities.map((c) => (
            <Chip key={c.city} label={`${cityName(c.city)} · ${c.count}`} active={draft.city === c.city} onPress={() => setDraft({ ...draft, city: c.city })} />
          ))}
        </View>
        <Text style={[styles.muted, { fontSize: 12 }]}>{t("Filters apply to both the list and the map.")}</Text>
      </Sheet>
    </View>
  );
}
