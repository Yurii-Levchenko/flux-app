// Мої івенти («Your Events → View All»): Going / Interested / Invited / Hosting / Past.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";

import { ApiError, listEvents } from "../src/api";
import { EventList, EventTimeline } from "../src/EventCard";
import { useSession } from "../src/supabase";
import type { EventScope, EventSummary } from "../src/types";
import { Button, Chip, EmptyState, ErrorBox, Loading, styles } from "../src/ui";

const SCOPES: { value: EventScope; label: string; empty: string }[] = [
  { value: "going", label: "Going", empty: "Tap “Going” on an event and it lands here." },
  { value: "interested", label: "Interested", empty: "Events you starred show up here." },
  { value: "invited", label: "Invited", empty: "When a friend invites you, you'll see it here." },
  { value: "hosting", label: "Hosting", empty: "Create an event and manage RSVPs from here." },
  { value: "past", label: "Past", empty: "Events you went to stay here as a memory." },
];

export default function MyEvents() {
  const session = useSession();
  const [scope, setScope] = useState<EventScope>("going");
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!session) return;
    setError(null);
    setEvents(null);
    listEvents({ scope, limit: 100 }).then(
      (r) => setEvents(r.items),
      (e) => setError(e instanceof ApiError ? e.message : "Couldn't load your events."),
    );
  }, [scope, session]);
  useFocusEffect(load);

  if (session === undefined) return <Loading />;
  if (!session) {
    return (
      <View style={[styles.screen, styles.content]}>
        <EmptyState art="search" title="Sign in to see your events" text="RSVPs, invites and events you host live in your account, so they follow you to every device.">
          <Button title="Sign in" icon="log-in-outline" onPress={() => router.push("/login")} />
        </EmptyState>
      </View>
    );
  }

  const current = SCOPES.find((s) => s.value === scope)!;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SCOPES.map((s) => (
          <Chip key={s.value} label={s.label} active={scope === s.value} onPress={() => setScope(s.value)} />
        ))}
      </ScrollView>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!events && !error && <Loading />}
      {events && events.length === 0 && (
        <EmptyState art="search" title={`Nothing in “${current.label}”`} text={current.empty}>
          {scope === "hosting" ? (
            <Button title="Create an event" icon="add" variant="gold" onPress={() => router.push("/event/new")} />
          ) : (
            <Button title="Discover events" variant="secondary" onPress={() => router.navigate("/events")} />
          )}
        </EmptyState>
      )}
      {events && events.length > 0 && (scope === "past" ? <EventList events={events} variant="mine" /> : <EventTimeline events={events} />)}
    </ScrollView>
  );
}
