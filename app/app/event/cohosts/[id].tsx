// Співорганізатори (лише головний хост): додати друга одним тапом або прибрати. Співорганізатор може публікувати анонси.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import { ApiError, addCohost, getEvent, getFriends, removeCohost } from "../../../src/api";
import { t } from "../../../src/i18n";
import { PersonRow } from "../../../src/people";
import { toast } from "../../../src/toast";
import type { EventDetail, Profile } from "../../../src/types";
import { Button, EmptyState, ErrorBox, ListGroup, Loading, SearchField, SectionHeader, colors, styles } from "../../../src/ui";

export default function Cohosts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [friends, setFriends] = useState<Profile[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getEvent(id), getFriends()]).then(
      ([e, f]) => {
        setEvent(e);
        setFriends(f.friends);
      },
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load your friends.")),
    );
  }, [id]);

  async function toggle(p: Profile, isCohost: boolean) {
    setBusy(p.handle);
    try {
      setEvent(isCohost ? await removeCohost(id, p.handle) : await addCohost(id, p.handle));
      toast(isCohost ? t("{name} is no longer a co-host", { name: p.display_name }) : t("{name} is now a co-host", { name: p.display_name }));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't update co-hosts."));
    } finally {
      setBusy(null);
    }
  }

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} />
      </View>
    );
  if (!friends || !event) return <Loading label={t("Loading friends…")} />;

  const cohosts = (event.hosts ?? []).slice(1);
  const cohostSet = new Set(cohosts.map((h) => h.handle));
  const q = query.trim().toLowerCase();
  const shown = friends.filter((f) => !cohostSet.has(f.handle) && (!q || f.display_name.toLowerCase().includes(q) || f.handle.includes(q)));

  const row = (p: Profile, isCohost: boolean, last: boolean) => (
    <PersonRow
      key={p.handle}
      person={p}
      last={last}
      onPress={() => (busy ? undefined : toggle(p, isCohost))}
      right={
        busy === p.handle ? (
          <ActivityIndicator color={colors.muted} />
        ) : (
          <Ionicons name={isCohost ? "remove-circle-outline" : "add-circle-outline"} size={24} color={isCohost ? colors.down : colors.navy} />
        )
      }
    />
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { gap: 12, paddingBottom: 40 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>{t("Co-hosts are shown next to you on the event page and can post announcements.")}</Text>
      {cohosts.length > 0 && (
        <>
          <SectionHeader title={t("Co-hosts")} />
          <ListGroup>{cohosts.map((p, i) => row(p, true, i === cohosts.length - 1))}</ListGroup>
        </>
      )}
      <SectionHeader title={t("Friends")} />
      {friends.length === 0 ? (
        <EmptyState art="search" title={t("No friends yet")} text={t("Add collectors you trade with, then make them co-hosts.")}>
          <Button title={t("Find friends")} icon="person-add-outline" onPress={() => router.push("/friends")} />
        </EmptyState>
      ) : (
        <>
          <SearchField value={query} onChangeText={setQuery} placeholder={t("Search friends")} />
          {shown.length > 0 && <ListGroup>{shown.map((p, i) => row(p, false, i === shown.length - 1))}</ListGroup>}
        </>
      )}
    </ScrollView>
  );
}
