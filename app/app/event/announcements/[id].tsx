// Усі анонси івенту (All Blasts у Luma): новіші першими, повний текст. Автор або головний хост може видалити анонс.
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";

import { AnnouncementCard } from "../../../src/announcements";
import { ApiError, deleteAnnouncement, getEvent, listAnnouncements } from "../../../src/api";
import { t } from "../../../src/i18n";
import { toast } from "../../../src/toast";
import type { Announcement, EventDetail } from "../../../src/types";
import { Button, EmptyState, ErrorBox, HeaderAction, IconButton, Loading, confirmAction, styles } from "../../../src/ui";

export default function Announcements() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([getEvent(id), listAnnouncements(id)]).then(
      ([e, list]) => {
        setEvent(e);
        setItems(list.items);
      },
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load announcements.")),
    );
  }, [id]);
  useFocusEffect(load);

  async function remove(a: Announcement) {
    if (!(await confirmAction(t("Delete announcement?"), t("Guests won't see it anymore."), t("Delete")))) return;
    try {
      await deleteAnnouncement(id, a.id);
      setItems((prev) => prev?.filter((x) => x.id !== a.id) ?? null);
      toast(t("Announcement deleted"));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't delete the announcement."));
    }
  }

  const compose = () => router.push(`/event/announce/${id}`);
  const header = (
    <Stack.Screen
      options={{
        title: t("Announcements"),
        headerRight: event?.can_announce
          ? () => (
              <HeaderAction>
                <IconButton icon="add" label={t("New announcement")} onPress={compose} />
              </HeaderAction>
            )
          : undefined,
      }}
    />
  );

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        {header}
        <ErrorBox message={error} onRetry={load} />
      </View>
    );
  if (!items) return <Loading />;

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={[styles.content, { gap: 12, paddingBottom: 40 }]}>
        {items.length === 0 ? (
          <EmptyState art="search" title={t("No announcements yet")} text={t("Organizers' updates about the event will appear here.")}>
            {event?.can_announce && <Button title={t("New announcement")} icon="megaphone-outline" onPress={compose} />}
          </EmptyState>
        ) : (
          items.map((a) => (
            <AnnouncementCard key={a.id} item={a} right={a.can_delete ? <IconButton icon="trash-outline" label={t("Delete")} onPress={() => remove(a)} /> : undefined} />
          ))
        )}
      </ScrollView>
    </View>
  );
}
