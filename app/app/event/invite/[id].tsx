// Запросити друзів на івент: список друзів з галочками, пошук, «Send invites».
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ApiError, getEvent, getFriends, inviteToEvent } from "../../../src/api";
import { t, tn } from "../../../src/i18n";
import { PersonRow } from "../../../src/people";
import { toast } from "../../../src/toast";
import type { EventDetail, Profile } from "../../../src/types";
import { Button, EmptyState, ErrorBox, ListGroup, Loading, SearchField, colors, styles } from "../../../src/ui";

export default function Invite() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [friends, setFriends] = useState<Profile[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([getEvent(id), getFriends()]).then(
      ([e, f]) => {
        setEvent(e);
        setFriends(f.friends);
      },
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load your friends.")),
    );
  }, [id]);

  const already = useMemo(() => new Set(event?.going.map((p) => p.handle)), [event]);
  const shown = (friends ?? []).filter((f) => {
    const q = query.trim().toLowerCase();
    return !q || f.display_name.toLowerCase().includes(q) || f.handle.includes(q);
  });

  function toggle(handle: string) {
    const next = new Set(picked);
    if (next.has(handle)) next.delete(handle);
    else next.add(handle);
    setPicked(next);
  }

  async function send() {
    setSending(true);
    try {
      const res = await inviteToEvent(id, [...picked]);
      toast(res.invited ? tn(res.invited, "Invited {n} friend", "Invited {n} friends") : t("They're already on the list"));
      router.back();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't send invites."));
      setSending(false);
    }
  }

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} />
      </View>
    );
  if (!friends || !event) return <Loading label={t("Loading friends…")} />;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.muted}>{t("Invite friends to «{title}». They'll see it under Events → Invited.", { title: event.title })}</Text>
        {friends.length === 0 ? (
          <EmptyState art="search" title={t("No friends yet")} text={t("Add collectors you trade with, then invite them to your events.")}>
            <Button title={t("Find friends")} icon="person-add-outline" onPress={() => router.push("/friends")} />
          </EmptyState>
        ) : (
          <>
            <SearchField value={query} onChangeText={setQuery} placeholder={t("Search friends")} />
            <ListGroup>
              {shown.map((f, i) => {
                const going = already.has(f.handle);
                const on = picked.has(f.handle);
                return (
                  <PersonRow
                    key={f.handle}
                    person={f}
                    last={i === shown.length - 1}
                    onPress={going ? () => undefined : () => toggle(f.handle)}
                    right={
                      going ? (
                        <Text style={[styles.muted, { fontSize: 13 }]}>{t("Already going")}</Text>
                      ) : (
                        <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={24} color={on ? colors.up : colors.faint} />
                      )
                    }
                  />
                );
              })}
            </ListGroup>
          </>
        )}
      </ScrollView>
      {friends.length > 0 && (
        <View style={{ position: "absolute", left: 16, right: 16, bottom: 30 }}>
          <Button
            title={picked.size ? tn(picked.size, "Send {n} invite", "Send {n} invites") : t("Pick friends to invite")}
            icon="paper-plane-outline"
            disabled={!picked.size}
            loading={sending}
            onPress={send}
          />
        </View>
      )}
    </View>
  );
}
