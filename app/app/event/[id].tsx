// Івент: обкладинка, коли й де (з картою), хост, RSVP, хто йде, запрошення друзів; хосту — редагування і видалення.
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, deleteEvent, getEvent, rsvpEvent } from "../../src/api";
import { EventCover } from "../../src/EventCard";
import { EventsMap } from "../../src/EventsMap";
import { VISIBILITY, category, dayLabel, directionsUrl, feeLabel, monthDay, timeRange, tzNote } from "../../src/events";
import { Avatar, AvatarStack, PersonRow, friendsLabel } from "../../src/people";
import { useSession } from "../../src/supabase";
import { toast } from "../../src/toast";
import type { EventDetail } from "../../src/types";
import { Button, Card, ErrorBox, IconButton, ListGroup, Loading, Pill, SectionLabel, colors, fonts, styles, type IconName } from "../../src/ui";

type Rsvp = "going" | "interested" | "declined" | "none";

function confirm(title: string, text: string, action: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(window.confirm(`${title}\n\n${text}`));
  return new Promise((resolve) =>
    Alert.alert(title, text, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: action, style: "destructive", onPress: () => resolve(true) },
    ]),
  );
}

function InfoRow({ icon, title, text, onPress }: { icon: IconName; title: string; text?: string | null; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <View style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}>
        <Ionicons name={icon} size={20} color={colors.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { fontFamily: fonts.extrabold }]}>{title}</Text>
        {text ? <Text style={styles.muted}>{text}</Text> : null}
      </View>
      {onPress && <Ionicons name="arrow-up-outline" size={16} color={colors.faint} style={{ transform: [{ rotate: "45deg" }] }} />}
    </Pressable>
  );
}

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Rsvp | "delete" | null>(null);

  const load = useCallback(() => {
    setError(null);
    getEvent(id).then(setEvent, (e) => setError(e instanceof ApiError && e.status === 404 ? "This event doesn't exist or is private." : "Couldn't load the event."));
  }, [id]);
  useFocusEffect(load);

  async function rsvp(status: Rsvp) {
    if (!session) {
      router.push("/login");
      return;
    }
    setBusy(status);
    try {
      setEvent(await rsvpEvent(id, status));
      if (status === "going") toast("You're going! 🎉");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't save your RSVP.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!(await confirm("Delete event?", "Guests won't see it anymore. This can't be undone.", "Delete"))) return;
    setBusy("delete");
    try {
      await deleteEvent(id);
      toast("Event deleted");
      router.back();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't delete the event.");
      setBusy(null);
    }
  }

  if (error) {
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} onRetry={load} />
      </View>
    );
  }
  if (!event) return <Loading label="Loading event…" />;

  const cat = category(event.category);
  const vis = VISIBILITY.find((v) => v.value === event.visibility);
  const full = event.capacity !== null && event.going_count >= event.capacity;
  const day = dayLabel(event.starts_at, event.city);
  const others = event.going.filter((p) => p.handle !== event.host.handle);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: "",
          headerRight: event.is_host ? () => <IconButton icon="create-outline" label="Edit event" onPress={() => router.push(`/event/edit/${event.id}`)} /> : undefined,
        }}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 140 }]}>
        <EventCover cover={event.cover} cat={event.category} big style={{ height: 200, borderRadius: 24 }} />

        {event.invited_by && event.my_status === "invited" && (
          <Card style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.blueSoft, borderColor: colors.blueSoft }}>
            <Avatar person={event.invited_by} size={32} />
            <Text style={[styles.body, { flex: 1 }]}>
              <Text style={{ fontFamily: fonts.extrabold }}>{event.invited_by.display_name}</Text> invited you
            </Text>
          </Card>
        )}

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Pill label={cat.label} tone="navy" />
            {vis && vis.value !== "public" && <Pill label={vis.label} tone="muted" />}
            {full && <Pill label="Full" tone="down" />}
          </View>
          <Text style={[styles.h1, { fontSize: 28 }]}>{event.title}</Text>
          <Pressable onPress={() => router.push(`/user/${event.host.handle}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Avatar person={event.host} size={24} />
            <Text style={styles.muted}>
              Hosted by <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{event.host.display_name}</Text>
            </Text>
          </Pressable>
        </View>

        <View style={{ gap: 14 }}>
          <InfoRow
            icon="calendar-outline"
            title={`${day}${day.startsWith("To") ? `, ${monthDay(event.starts_at, event.city)}` : ""}`}
            text={[timeRange(event), tzNote(event.city)].filter(Boolean).join(" · ")}
          />
          <InfoRow
            icon="location-outline"
            title={event.venue ?? event.city}
            text={[event.address, event.venue ? event.city : null].filter(Boolean).join(", ") || null}
            onPress={() => Linking.openURL(directionsUrl(event))}
          />
          <InfoRow
            icon="ticket-outline"
            title={feeLabel(event.entry_fee)}
            text={event.capacity ? `${event.going_count} / ${event.capacity} spots taken` : `${event.going_count} going${event.interested_count ? ` · ${event.interested_count} interested` : ""}`}
          />
        </View>

        {event.is_host ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.h3}>You're hosting</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button title="Edit" icon="create-outline" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push(`/event/edit/${event.id}`)} />
              <Button title="Invite" icon="person-add-outline" small style={{ flex: 1 }} onPress={() => router.push(`/event/invite/${event.id}`)} />
            </View>
          </Card>
        ) : (
          <Card style={{ gap: 10 }}>
            <Text style={styles.h3}>
              {event.my_status === "going"
                ? "You're going 🎉"
                : event.my_status === "interested"
                  ? "You're interested"
                  : event.my_status === "declined"
                    ? "You said you can't go"
                    : full
                      ? "This event is full"
                      : "Will you be there?"}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                title={event.my_status === "going" ? "Going" : "Going"}
                icon={event.my_status === "going" ? "checkmark-circle" : "checkmark-circle-outline"}
                variant={event.my_status === "going" ? "primary" : "secondary"}
                small
                style={{ flex: 1 }}
                loading={busy === "going"}
                disabled={full && event.my_status !== "going"}
                onPress={() => rsvp(event.my_status === "going" ? "none" : "going")}
              />
              <Button
                title="Interested"
                icon={event.my_status === "interested" ? "star" : "star-outline"}
                variant={event.my_status === "interested" ? "gold" : "secondary"}
                small
                style={{ flex: 1 }}
                loading={busy === "interested"}
                onPress={() => rsvp(event.my_status === "interested" ? "none" : "interested")}
              />
            </View>
            {(event.my_status === "going" || event.my_status === "interested" || event.my_status === "invited") && (
              <Button title="Can't go" variant="ghost" small loading={busy === "declined"} onPress={() => rsvp("declined")} />
            )}
            {event.can_invite && <Button title="Invite friends" icon="person-add-outline" variant="secondary" small onPress={() => router.push(`/event/invite/${event.id}`)} />}
            {!session && <Text style={[styles.muted, { fontSize: 13, textAlign: "center" }]}>Sign in to RSVP and invite friends.</Text>}
          </Card>
        )}

        {event.description ? (
          <View style={{ gap: 6 }}>
            <SectionLabel>About</SectionLabel>
            <Text style={[styles.body, { lineHeight: 22 }]}>{event.description}</Text>
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          <SectionLabel>Location</SectionLabel>
          <EventsMap pins={[{ id: event.id, lat: event.lat, lng: event.lng, color: cat.color, title: event.title }]} zoom={15} style={{ height: 200 }} />
          <Button title="Get directions" icon="navigate-outline" variant="secondary" small onPress={() => Linking.openURL(directionsUrl(event))} />
        </View>

        <View style={{ gap: 8 }}>
          <SectionLabel>{`Who's coming · ${event.going_count} going`}</SectionLabel>
          {event.friends_going.length > 0 && <AvatarStack people={event.friends_going} label={friendsLabel(event.friends_going)} />}
          <ListGroup>
            <PersonRow person={event.host} right={<Pill label="Host" tone="gold" />} last={others.length === 0} />
            {others.slice(0, 30).map((p, i) => (
              <PersonRow key={p.handle} person={p} last={i === Math.min(others.length, 30) - 1} />
            ))}
          </ListGroup>
          {others.length > 30 && <Text style={styles.muted}>and {others.length - 30} more</Text>}
        </View>

        {event.is_host && <Button title="Delete event" icon="trash-outline" variant="danger" loading={busy === "delete"} onPress={remove} />}
      </ScrollView>
    </View>
  );
}
