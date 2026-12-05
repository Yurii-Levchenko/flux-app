// Чати: мої розмови (новіші першими, непрочитані жирним), новий чат, пошук колекціонерів і друзі.
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { askToSignIn } from "../../src/authGate";
import { ApiError, listChats } from "../../src/api";
import { setUnreadChats, shortTime } from "../../src/chats";
import { locale, t } from "../../src/i18n";
import { ChatAvatar } from "../../src/people";
import { useSession } from "../../src/supabase";
import type { Chat } from "../../src/types";
import { Button, EmptyState, ErrorBox, HeaderAction, IconButton, ListGroup, Loading, colors, fonts, styles } from "../../src/ui";

function ChatRow({ chat, last }: { chat: Chat; last: boolean }) {
  const msg = chat.last_message;
  const preview = msg ? (msg.mine ? t("You: {text}", { text: msg.body }) : chat.is_group ? `${msg.sender.display_name}: ${msg.body}` : msg.body) : t("No messages yet");
  const bold = chat.unread > 0;
  return (
    <Pressable
      onPress={() => router.push(`/chats/${chat.id}`)}
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
        !last && { borderBottomWidth: 1, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <ChatAvatar chat={chat} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[styles.body, { flex: 1, fontFamily: fonts.bold }]} numberOfLines={1}>
            {chat.title}
          </Text>
          <Text style={[styles.muted, { fontSize: 12, color: bold ? colors.navy : colors.muted }]}>{shortTime(chat.updated_at, locale())}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[styles.muted, { flex: 1 }, bold && { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {preview}
          </Text>
          {bold && (
            <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: colors.bg, fontFamily: fonts.extrabold, fontSize: 12 }}>{chat.unread > 99 ? "99+" : chat.unread}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export default function Chats() {
  const session = useSession();
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!session) return;
    setError(null);
    listChats().then(
      (r) => {
        setChats(r.items);
        setUnreadChats(r.unread_total);
      },
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load chats.")),
    );
  }, [session]);
  useFocusEffect(load);

  const header = (
    <Stack.Screen
      options={{
        title: t("Chats"),
        headerRight: session
          ? () => (
              <HeaderAction>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <IconButton icon="people-outline" label={t("Find collectors")} onPress={() => router.push("/friends")} />
                  <IconButton icon="create-outline" dark label={t("New chat")} onPress={() => router.push("/chats/new")} />
                </View>
              </HeaderAction>
            )
          : undefined,
      }}
    />
  );

  if (session === undefined) return <Loading />;
  if (!session) {
    return (
      <View style={[styles.screen, styles.content]}>
        {header}
        <EmptyState art="search" title={t("Sign in to chat")} text={t("Message collectors to arrange trades and meetups.")}>
          <Button title={t("Sign in")} icon="log-in-outline" onPress={() => askToSignIn("chats")} />
          <Button title={t("Create account")} variant="secondary" onPress={() => askToSignIn("chats", { mode: "signup" })} />
        </EmptyState>
      </View>
    );
  }
  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        {header}
        <ErrorBox message={error} onRetry={load} />
      </View>
    );
  if (!chats) return <Loading />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: 40 }]}>
      {header}
      {chats.length === 0 ? (
        <EmptyState art="search" title={t("No chats yet")} text={t("Find a collector by @handle or name and say hi — arrange a trade or meet at an event.")}>
          <Button title={t("New chat")} icon="create-outline" onPress={() => router.push("/chats/new")} />
          <Button title={t("Find collectors")} icon="people-outline" variant="secondary" onPress={() => router.push("/friends")} />
        </EmptyState>
      ) : (
        <ListGroup>
          {chats.map((c, i) => (
            <ChatRow key={c.id} chat={c} last={i === chats.length - 1} />
          ))}
        </ListGroup>
      )}
      {chats.length > 0 && (
        <Pressable onPress={() => router.push("/friends")} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", padding: 8 }}>
          <Ionicons name="person-add-outline" size={16} color={colors.navy} />
          <Text style={{ color: colors.navy, fontFamily: fonts.bold }}>{t("Find collectors and add friends")}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
