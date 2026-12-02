// Публічний профіль колекціонера: хто він, кнопка дружби, картки з тегами («шукаю», «продаю»…), його івенти.
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ApiError, acceptFriend, dropFriendRequest, getUser, removeFriend, requestFriend } from "../../src/api";
import { CardGrid } from "../../src/cards";
import { EventRow } from "../../src/EventCard";
import { TAGS } from "../../src/marks";
import { Avatar } from "../../src/people";
import { markImage } from "../../src/SavedList";
import { useSession } from "../../src/supabase";
import { toast } from "../../src/toast";
import type { CardTag, PublicProfile } from "../../src/types";
import { Button, Card, Chip, ErrorBox, Loading, SectionLabel, colors, fonts, styles } from "../../src/ui";

export default function UserScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const session = useSession();
  const [user, setUser] = useState<PublicProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tag, setTag] = useState<CardTag | null>(null);

  const load = useCallback(() => {
    setError(null);
    getUser(handle).then(setUser, (e) => setError(e instanceof ApiError && e.status === 404 ? "No collector with this handle." : "Couldn't load the profile."));
  }, [handle]);
  useFocusEffect(load);

  async function act(fn: () => Promise<unknown>, done: string) {
    if (!session) {
      router.push("/login");
      return;
    }
    setBusy(true);
    try {
      await fn();
      toast(done);
      load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} onRetry={load} />
      </View>
    );
  if (!user) return <Loading />;

  const tags = TAGS.filter((t) => user.tagged_cards.some((c) => c.tags.includes(t.value)));
  const cards = tag ? user.tagged_cards.filter((c) => c.tags.includes(tag)) : user.tagged_cards;

  const action = {
    self: <Button title="Edit profile" icon="create-outline" variant="secondary" onPress={() => router.push("/friends")} />,
    friend: (
      <Button title="Friends ✓" variant="secondary" loading={busy} onPress={() => act(() => removeFriend(user.handle), "Removed from friends")} />
    ),
    incoming: (
      <Button title="Accept friend request" icon="checkmark" loading={busy} onPress={() => act(() => acceptFriend(user.request_id!), "You're friends now")} />
    ),
    outgoing: (
      <Button title="Request sent · Cancel" variant="secondary" loading={busy} onPress={() => act(() => dropFriendRequest(user.request_id!), "Request cancelled")} />
    ),
    none: <Button title="Add friend" icon="person-add-outline" loading={busy} onPress={() => act(() => requestFriend(user.handle), "Friend request sent")} />,
  }[user.relation];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: `@${user.handle}` }} />
      <Card style={{ alignItems: "center", gap: 8, paddingVertical: 22 }}>
        <Avatar person={user} size={76} />
        <Text style={styles.h2}>{user.display_name}</Text>
        <Text style={styles.muted}>
          @{user.handle}
          {user.city ? ` · ${user.city}` : ""}
        </Text>
        {user.bio ? <Text style={[styles.body, { textAlign: "center" }]}>{user.bio}</Text> : null}
        <View style={{ flexDirection: "row", gap: 24, marginTop: 6 }}>
          <Stat value={user.friends_count} label="friends" />
          <Stat value={user.tagged_cards.length} label="tagged cards" />
          <Stat value={user.hosting.length} label="events" />
        </View>
        <View style={{ alignSelf: "stretch", marginTop: 8 }}>{action}</View>
      </Card>

      {user.tagged_cards.length > 0 && (
        <View style={{ gap: 10 }}>
          <SectionLabel>Cards</SectionLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip label={`All · ${user.tagged_cards.length}`} active={!tag} onPress={() => setTag(null)} />
            {tags.map((t) => (
              <Chip key={t.value} label={t.label} active={tag === t.value} onPress={() => setTag(t.value)} />
            ))}
          </View>
          <CardGrid
            layout="3"
            cards={cards.map((m) => ({
              key: m.card_id,
              cardId: m.card_id,
              name: m.name,
              image: markImage(m),
              subtitle: m.tags.map((x) => TAGS.find((t) => t.value === x)?.label).join(" · "),
              lang: m.image?.includes("/ja/") ? "ja" : "en",
            }))}
          />
        </View>
      )}

      {user.hosting.length > 0 && (
        <View style={{ gap: 10 }}>
          <SectionLabel>Hosting</SectionLabel>
          {user.hosting.map((e) => (
            <EventRow key={e.id} event={e} />
          ))}
        </View>
      )}

      {user.tagged_cards.length === 0 && user.hosting.length === 0 && (
        <Text style={[styles.muted, { textAlign: "center", marginTop: 12 }]}>No tagged cards or upcoming events yet.</Text>
      )}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 20, color: colors.text }}>{value}</Text>
      <Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}
