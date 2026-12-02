// Івенти одного міста: карта з усіма мітками і стрічка за днями.
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text } from "react-native";

import { ApiError, listEvents } from "../../src/api";
import { EventTimeline } from "../../src/EventCard";
import { EventsMap } from "../../src/EventsMap";
import { category, cityName } from "../../src/events";
import { t, tn } from "../../src/i18n";
import type { EventSummary } from "../../src/types";
import { EmptyState, ErrorBox, Loading, styles } from "../../src/ui";

export default function City() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const city = decodeURIComponent(name);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listEvents({ city, limit: 100 }).then(
      (r) => setEvents(r.items),
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load events.")),
    );
  }, [city]);
  useFocusEffect(load);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: cityName(city) }} />
      {events && <Text style={styles.muted}>{tn(events.length, "{n} upcoming event", "{n} upcoming events")}</Text>}
      {error && <ErrorBox message={error} onRetry={load} />}
      {!events && !error && <Loading />}
      {events && events.length > 0 && (
        <>
          <EventsMap
            pins={events.map((e) => ({ id: e.id, lat: e.lat, lng: e.lng, color: category(e.category).color, title: e.title }))}
            onPinPress={(id) => router.push(`/event/${id}`)}
            style={{ height: 220 }}
          />
          <EventTimeline events={events} />
        </>
      )}
      {events && events.length === 0 && <EmptyState art="search" title={t("Nothing planned in {city}", { city: cityName(city) })} text={t("Check back soon, or host the first event here.")} />}
    </ScrollView>
  );
}
