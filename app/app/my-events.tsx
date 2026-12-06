// Мої івенти («Your Events → View All»): Going / Interested / Invited / Hosting / Past.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";

import { askToSignIn } from "../src/authGate";
import { ApiError, listEvents } from "../src/api";
import { EventList, EventTimeline } from "../src/EventCard";
import { t, tk } from "../src/i18n";
import { startNewEvent } from "../src/plans";
import { usePrefs } from "../src/prefs";
import { useSession } from "../src/supabase";
import type { EventScope, EventSummary } from "../src/types";
import { Button, Chip, EmptyState, ErrorBox, Loading, styles } from "../src/ui";

const SCOPES: { value: EventScope; label: string; empty: string }[] = [
  { value: "going", label: tk("Going"), empty: tk("Tap “Going” on an event and it lands here.") },
  { value: "interested", label: tk("Interested"), empty: tk("Events you starred show up here.") },
  { value: "invited", label: tk("Invited"), empty: tk("When a friend invites you, you'll see it here.") },
  { value: "hosting", label: tk("Hosting"), empty: tk("Create an event and manage RSVPs from here.") },
  { value: "past", label: tk("Past"), empty: tk("Events you went to stay here as a memory.") },
];

export default function MyEvents() {
  const session = useSession();
  const plan = usePrefs().plan;
  const [scope, setScope] = useState<EventScope>("going");
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!session) return;
    setError(null);
    setEvents(null);
    listEvents({ scope, limit: 100 }).then(
      (r) => setEvents(r.items),
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load your events.")),
    );
  }, [scope, session]);
  useFocusEffect(load);

  if (session === undefined) return <Loading />;
  if (!session) {
    return (
      <View style={[styles.screen, styles.content]}>
        <EmptyState art="search" title={t("Sign in to see your events")} text={t("RSVPs, invites and events you host live in your account, so they follow you to every device.")}>
          <Button title={t("Sign in")} icon="log-in-outline" onPress={() => askToSignIn("my_events")} />
        </EmptyState>
      </View>
    );
  }

  const current = SCOPES.find((s) => s.value === scope)!;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SCOPES.map((s) => (
          <Chip key={s.value} label={t(s.label)} active={scope === s.value} onPress={() => setScope(s.value)} />
        ))}
      </ScrollView>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!events && !error && <Loading />}
      {events && events.length === 0 && (
        <EmptyState art="search" title={t("Nothing in “{scope}”", { scope: t(current.label) })} text={t(current.empty)}>
          {scope === "hosting" ? (
            <Button title={t("Create an event")} icon="add" variant="gold" onPress={() => startNewEvent(true, plan)} />
          ) : (
            <Button title={t("Discover events")} variant="secondary" onPress={() => router.navigate("/events")} />
          )}
        </EmptyState>
      )}
      {events && events.length > 0 && (scope === "past" ? <EventList events={events} variant="mine" /> : <EventTimeline events={events} />)}
    </ScrollView>
  );
}
