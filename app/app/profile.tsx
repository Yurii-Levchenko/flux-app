// Профіль: хто я (гість або акаунт), розмір колекції, експорт даних, вихід, видалення акаунта.
import { useFocusEffect, router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, Share, Text, View } from "react-native";

import { ApiError, deleteAccount, exportMyData, getMe } from "../src/api";
import { supabase, useSession } from "../src/supabase";
import type { Me } from "../src/types";
import { Button, ErrorBox, colors, shortDate, styles } from "../src/ui";

function confirmDelete(): Promise<boolean> {
  const text = "This deletes your account and your whole collection. It can't be undone.";
  if (Platform.OS === "web") return Promise.resolve(window.confirm(text));
  return new Promise((resolve) => {
    Alert.alert("Delete account?", text, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Delete", style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

export default function ProfileScreen() {
  const session = useSession();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"export" | "delete" | "logout" | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setMe(await getMe());
    } catch (e) {
      // Гість, який ще нічого не додав, — профілю на сервері немає, це нормально.
      if (e instanceof ApiError && e.status === 404) setMe(null);
      else setError(e instanceof ApiError ? e.message : "Could not load your profile.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (session !== undefined) load();
    }, [session, load]),
  );

  async function download() {
    setBusy("export");
    try {
      const text = JSON.stringify(await exportMyData(), null, 2);
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "mintbinder-data.json";
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ message: text, title: "My Mintbinder data" });
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not export your data.");
    } finally {
      setBusy(null);
    }
  }

  async function logout() {
    setBusy("logout");
    await supabase.auth.signOut();
    setBusy(null);
    router.replace("/");
  }

  async function remove() {
    if (!(await confirmDelete())) return;
    setBusy("delete");
    try {
      await deleteAccount();
      await supabase.auth.signOut();
      router.replace("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not delete the account.");
    } finally {
      setBusy(null);
    }
  }

  if (session === undefined) {
    return (
      <View style={[styles.screen, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator color={colors.mint} size="large" />
      </View>
    );
  }

  const cards = me?.portfolio_items ?? 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {error && <ErrorBox message={error} onRetry={load} />}

      {session ? (
        <View style={styles.card}>
          <Text style={styles.muted}>Signed in as</Text>
          <Text style={styles.h2}>{session.user.email}</Text>
          {me && <Text style={styles.muted}>Member since {shortDate(me.created_at)}</Text>}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.h2}>You're using Mintbinder as a guest</Text>
          <Text style={styles.body}>
            Your collection is saved on this device only. Create a free account to keep it safe and open it on any
            device.
          </Text>
          <Button title="Create account" onPress={() => router.push("/signup")} />
          <Button title="Log in" variant="secondary" onPress={() => router.push("/login")} />
        </View>
      )}

      <View style={[styles.card, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
        <View>
          <Text style={styles.muted}>Cards in collection</Text>
          <Text style={styles.big}>{cards}</Text>
        </View>
        <Button title="Open" variant="secondary" onPress={() => router.push("/portfolio")} />
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Your data</Text>
        <Text style={styles.muted}>We never store your card photos. Download everything we keep about you as a file.</Text>
        <Button title="Download my data" variant="secondary" onPress={download} loading={busy === "export"} disabled={!me} />
      </View>

      {session && (
        <>
          <Button title="Log out" variant="secondary" onPress={logout} loading={busy === "logout"} />
          <Button title="Delete account" variant="danger" onPress={remove} loading={busy === "delete"} />
        </>
      )}
    </ScrollView>
  );
}
