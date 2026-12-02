// Редагування івенту (тільки хост).
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { ApiError, getEvent, listCities, updateEvent } from "../../../src/api";
import { EventForm } from "../../../src/EventForm";
import { t } from "../../../src/i18n";
import { toast } from "../../../src/toast";
import type { CityCount, EventDetail } from "../../../src/types";
import { ErrorBox, Loading, styles } from "../../../src/ui";

export default function EditEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [cities, setCities] = useState<CityCount[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getEvent(id).then(
      (e) => (e.is_host ? setEvent(e) : setError(t("Only the host can edit this event."))),
      () => setError(t("Couldn't load the event.")),
    );
    listCities().then(setCities, () => undefined);
  }, [id]);

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} />
      </View>
    );
  if (!event) return <Loading />;

  return (
    <EventForm
      initial={event}
      knownCities={cities}
      submitTitle={t("Save changes")}
      onSubmit={async (data) => {
        try {
          await updateEvent(id, data);
          toast(t("Saved"));
          router.back();
        } catch (e) {
          throw new Error(e instanceof ApiError ? e.message : t("Couldn't save the event."));
        }
      }}
    />
  );
}
