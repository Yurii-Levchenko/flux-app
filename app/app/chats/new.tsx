// Новий чат: друзі або пошук будь-якого колекціонера за @ніком чи ім'ям. Одна людина — особистий чат,
// кілька — група (назва за бажанням).
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, createChat, getFriends, searchUsers } from "../../src/api";
import { t, tn } from "../../src/i18n";
import { PersonRow } from "../../src/people";
import { toast } from "../../src/toast";
import type { Profile } from "../../src/types";
import { Button, Chip, ListGroup, Loading, SearchField, SectionLabel, colors, styles } from "../../src/ui";

export default function NewChat() {
  const [friends, setFriends] = useState<Profile[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Profile[] | null>(null);
  const [picked, setPicked] = useState<Profile[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getFriends().then((f) => setFriends(f.friends), () => setFriends([]));
  }, []);

  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => searchUsers(q).then(setResults, () => setResults([])), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const isPicked = (p: Profile) => picked.some((x) => x.handle === p.handle);
  const toggle = (p: Profile) => setPicked((prev) => (isPicked(p) ? prev.filter((x) => x.handle !== p.handle) : [...prev, p]));

  async function start() {
    setBusy(true);
    try {
      const chat = await createChat(
        picked.map((p) => p.handle),
        picked.length > 1 ? title.trim() || null : null,
      );
      router.replace(`/chats/${chat.id}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't start the chat."));
      setBusy(false);
    }
  }

  if (!friends) return <Loading />;
  const list = results ?? friends;
  const group = picked.length > 1;

  return (
    <KeyboardAvoidingView style={[styles.screen, { flex: 1 }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
        <SearchField value={query} onChangeText={setQuery} placeholder={t("Find collectors by @handle or name")} autoFocus />
        {picked.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {picked.map((p) => (
              <Chip key={p.handle} label={`${p.display_name} ✕`} active onPress={() => toggle(p)} />
            ))}
          </View>
        )}
        {group && (
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("Group name (optional)")}
            placeholderTextColor={colors.faint}
            maxLength={80}
            style={styles.input}
          />
        )}
        <SectionLabel>{results ? t("Search results") : t("Friends")}</SectionLabel>
        {list.length === 0 ? (
          <Text style={styles.muted}>
            {results ? t("No one found. Ask your friend for their @handle.") : t("No friends yet — search any collector by @handle or name above.")}
          </Text>
        ) : (
          <ListGroup>
            {list.map((p, i) => (
              <PersonRow
                key={p.handle}
                person={p}
                last={i === list.length - 1}
                onPress={() => toggle(p)}
                right={<Ionicons name={isPicked(p) ? "checkmark-circle" : "ellipse-outline"} size={24} color={isPicked(p) ? colors.up : colors.faint} />}
              />
            ))}
          </ListGroup>
        )}
      </ScrollView>
      <View style={{ position: "absolute", left: 16, right: 16, bottom: 30 }}>
        <Button
          title={picked.length === 0 ? t("Pick who to message") : group ? tn(picked.length + 1, "Create group · {n} person", "Create group · {n} people") : t("Message {name}", { name: picked[0].display_name })}
          icon={group ? "people-outline" : "chatbubble-outline"}
          disabled={picked.length === 0}
          loading={busy}
          onPress={start}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
