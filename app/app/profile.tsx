// Акаунт: хто я (гість або акаунт), розмір колекції, вихід, видалення акаунта. Копію даних видаємо на запит (див. Privacy).
import { useFocusEffect, router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Platform, ScrollView, Text, View } from "react-native";

import { reloadAccountData } from "../src/accountData";
import { ApiError, deleteAccount, getMe } from "../src/api";
import { t } from "../src/i18n";
import { supabase, useSession } from "../src/supabase";
import type { Me } from "../src/types";
import { Button, ErrorBox, Loading, colors, shortDate, styles } from "../src/ui";

function confirmDelete(): Promise<boolean> {
  const text = t("This deletes your account and your whole collection. It can't be undone.");
  if (Platform.OS === "web") return Promise.resolve(window.confirm(text));
  return new Promise((resolve) => {
    Alert.alert(t("Delete account?"), text, [
      { text: t("Cancel"), style: "cancel", onPress: () => resolve(false) },
      { text: t("Delete"), style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

export default function ProfileScreen() {
  const session = useSession();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"delete" | "logout" | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setMe(await getMe());
    } catch (e) {
      // Гість, який ще нічого не додав, — профілю на сервері немає, це нормально.
      if (e instanceof ApiError && e.status === 404) setMe(null);
      else setError(e instanceof ApiError ? e.message : t("Could not load your profile."));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (session !== undefined) load();
    }, [session, load]),
  );

  async function logout() {
    setBusy("logout");
    await supabase.auth.signOut();
    await reloadAccountData();
    setBusy(null);
    router.replace("/");
  }

  async function remove() {
    if (!(await confirmDelete())) return;
    setBusy("delete");
    try {
      await deleteAccount();
      await supabase.auth.signOut();
      await reloadAccountData();
      router.replace("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not delete the account."));
    } finally {
      setBusy(null);
    }
  }

  if (session === undefined) {
    return (
      <View style={[styles.screen, { justifyContent: "center", alignItems: "center" }]}>
        <Loading />
      </View>
    );
  }

  const cards = me?.portfolio_items ?? 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {error && <ErrorBox message={error} onRetry={load} />}

      {session ? (
        <View style={styles.card}>
          <Text style={styles.muted}>{t("Signed in as")}</Text>
          <Text style={styles.h2}>{session.user.email}</Text>
          {me && <Text style={styles.muted}>{t("Member since {date}", { date: shortDate(me.created_at) })}</Text>}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.h2}>{t("You're using Mintbinder as a guest")}</Text>
          <Text style={styles.body}>
            {t("Your collection is saved on this device only. Create a free account to keep it safe and open it on any device.")}
          </Text>
          <Button title={t("Create account")} onPress={() => router.push("/signup")} />
          <Button title={t("Log in")} variant="secondary" onPress={() => router.push("/login")} />
        </View>
      )}

      <View style={[styles.card, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
        <View>
          <Text style={styles.muted}>{t("Cards in collection")}</Text>
          <Text style={styles.big}>{cards}</Text>
        </View>
        <Button title={t("Open")} variant="secondary" onPress={() => router.push("/collection")} />
      </View>


      <Text style={[styles.muted, { textAlign: "center" }]} onPress={() => router.push("/privacy")}>
        {t("Want a copy of your data? See the Privacy Policy.")}
      </Text>

      {session && (
        <>
          <Button title={t("Log out")} variant="secondary" onPress={logout} loading={busy === "logout"} />
          <Button title={t("Delete account")} variant="danger" onPress={remove} loading={busy === "delete"} />
        </>
      )}
    </ScrollView>
  );
}
