// Публічний профіль колекціонера: хто він, кнопка дружби, картки з тегами («шукаю», «продаю»…), його івенти.
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { askToSignIn } from "../../src/authGate";
import { ApiError, acceptFriend, createChat, dropFriendRequest, getUser, removeFriend, requestFriend } from "../../src/api";
import { CardGrid } from "../../src/cards";
import { EventRow } from "../../src/EventCard";
import { t, tn } from "../../src/i18n";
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
    getUser(handle).then(setUser, (e) => setError(e instanceof ApiError && e.status === 404 ? t("No collector with this handle.") : t("Couldn't load the profile.")));
  }, [handle]);
  useFocusEffect(load);

  async function message() {
    if (!session) {
      askToSignIn("chats");
      return;
    }
    setBusy(true);
    try {
      const chat = await createChat([handle]);
      router.push(`/chats/${chat.id}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't start the chat."));
    } finally {
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    if (!session) {
      askToSignIn("friends");
      return;
    }
    setBusy(true);
    try {
      await fn();
      toast(done);
      load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Something went wrong."));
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

  const tags = TAGS.filter((tg) => user.tagged_cards.some((c) => c.tags.includes(tg.value)));
  const cards = tag ? user.tagged_cards.filter((c) => c.tags.includes(tag)) : user.tagged_cards;

  const action = {
    self: <Button title={t("Edit profile")} icon="create-outline" variant="secondary" onPress={() => router.push("/friends")} />,
    friend: (
      <Button title={t("Friends ✓")} variant="secondary" loading={busy} onPress={() => act(() => removeFriend(user.handle), t("Removed from friends"))} />
    ),
    incoming: (
      <Button title={t("Accept friend request")} icon="checkmark" loading={busy} onPress={() => act(() => acceptFriend(user.request_id!), t("You're friends now"))} />
    ),
    outgoing: (
      <Button title={t("Request sent · Cancel")} variant="secondary" loading={busy} onPress={() => act(() => dropFriendRequest(user.request_id!), t("Request cancelled"))} />
    ),
    none: <Button title={t("Add friend")} icon="person-add-outline" loading={busy} onPress={() => act(() => requestFriend(user.handle), t("Friend request sent"))} />,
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
          <Stat value={user.friends_count} label={tn(user.friends_count, "friend", "friends")} />
          <Stat value={user.tagged_cards.length} label={tn(user.tagged_cards.length, "tagged card", "tagged cards")} />
          <Stat value={user.hosting.length} label={tn(user.hosting.length, "event", "events")} />
        </View>
        <View style={{ alignSelf: "stretch", marginTop: 8, gap: 8 }}>
          {action}
          {user.relation !== "self" && <Button title={t("Message")} icon="chatbubble-outline" variant="secondary" disabled={busy} onPress={message} />}
        </View>
      </Card>

      {user.tagged_cards.length > 0 && (
        <View style={{ gap: 10 }}>
          <SectionLabel>{t("Cards")}</SectionLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip label={t("All · {n}", { n: user.tagged_cards.length })} active={!tag} onPress={() => setTag(null)} />
            {tags.map((tg) => (
              <Chip key={tg.value} label={t(tg.label)} active={tag === tg.value} onPress={() => setTag(tg.value)} />
            ))}
          </View>
          <CardGrid
            layout="3"
            cards={cards.map((m) => ({
              key: m.card_id,
              cardId: m.card_id,
              name: m.name,
              image: markImage(m),
              subtitle: m.tags.map((x) => { const l = TAGS.find((tg) => tg.value === x)?.label; return l ? t(l) : ""; }).join(" · "),
              lang: m.image?.includes("/ja/") ? "ja" : "en",
            }))}
          />
        </View>
      )}

      {user.hosting.length > 0 && (
        <View style={{ gap: 10 }}>
          <SectionLabel>{t("Hosting events")}</SectionLabel>
          {/* Тут немає заголовків за днями, тож показуємо дату разом з часом («Tomorrow, 6:00 PM»). */}
          {user.hosting.map((e, i) => (
            <EventRow key={e.id} event={e} variant="mine" last={i === user.hosting.length - 1} />
          ))}
        </View>
      )}

      {user.tagged_cards.length === 0 && user.hosting.length === 0 && (
        <Text style={[styles.muted, { textAlign: "center", marginTop: 12 }]}>{t("No tagged cards or upcoming events yet.")}</Text>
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
