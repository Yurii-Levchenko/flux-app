// Новий івент. Потрібен акаунт (гостям — пропозиція увійти).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { askToSignIn } from "../../src/authGate";
import { ApiError, createEvent, listCities } from "../../src/api";
import { EventForm } from "../../src/EventForm";
import { t } from "../../src/i18n";
import { useSession } from "../../src/supabase";
import { toast } from "../../src/toast";
import type { CityCount } from "../../src/types";
import { Button, EmptyState, Loading, styles } from "../../src/ui";

export default function NewEvent() {
  const session = useSession();
  const [cities, setCities] = useState<CityCount[]>([]);
  useEffect(() => {
    listCities().then(setCities, () => undefined);
  }, []);

  if (session === undefined) return <Loading />;
  if (!session) {
    return (
      <View style={[styles.screen, styles.content]}>
        <EmptyState art="search" title={t("Sign in to host events")} text={t("Events are tied to your account, so guests know who's hosting and you can manage RSVPs.")}>
          <Button title={t("Sign in")} icon="log-in-outline" onPress={() => askToSignIn("create_event", { replace: true })} />
          <Button title={t("Create account")} variant="secondary" onPress={() => askToSignIn("create_event", { mode: "signup", replace: true })} />
        </EmptyState>
      </View>
    );
  }

  return (
    <EventForm
      knownCities={cities}
      submitTitle={t("Create event")}
      onSubmit={async (data) => {
        try {
          const event = await createEvent(data);
          toast(t("Event created 🎉"));
          router.replace(`/event/${event.id}`);
        } catch (e) {
          throw new Error(e instanceof ApiError ? e.message : t("Couldn't create the event."));
        }
      }}
    />
  );
}
