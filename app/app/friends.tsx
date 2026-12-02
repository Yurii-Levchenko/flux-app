// Друзі: мій профіль (нік, ім'я, місто), пошук колекціонерів, вхідні запити, друзі, надіслані запити.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { askToSignIn } from "../src/authGate";
import { ApiError, acceptFriend, dropFriendRequest, getFriends, getMyProfile, requestFriend, searchUsers, updateMyProfile } from "../src/api";
import { Avatar, PersonRow } from "../src/people";
import { t } from "../src/i18n";
import { useSession } from "../src/supabase";
import { toast } from "../src/toast";
import type { FriendsResponse, Profile, UserOut } from "../src/types";
import { Button, Card, EmptyState, ErrorBox, ListGroup, Loading, SearchField, SectionLabel, colors, styles } from "../src/ui";

export default function Friends() {
  const session = useSession();
  const [me, setMe] = useState<Profile | null>(null);
  const [data, setData] = useState<FriendsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserOut[] | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    if (!session) return;
    setError(null);
    Promise.all([getMyProfile(), getFriends()]).then(
      ([p, f]) => {
        setMe(p);
        setData(f);
      },
      (e) => setError(e instanceof ApiError ? e.message : t("Couldn't load friends.")),
    );
  }, [session]);
  useFocusEffect(load);

  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2 || !session) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => searchUsers(q).then(setResults, () => setResults([])), 300);
    return () => clearTimeout(timer);
  }, [query, session]);

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast(done);
      load();
      if (query.trim().length >= 2) searchUsers(query.trim().replace(/^@/, "")).then(setResults, () => undefined);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Something went wrong."));
    }
  }

  if (session === undefined) return <Loading />;
  if (!session) {
    return (
      <View style={[styles.screen, styles.content]}>
        <EmptyState art="search" title={t("Sign in to add friends")} text={t("Friends see what you're hunting for and trading, and you can invite each other to events.")}>
          <Button title={t("Sign in")} icon="log-in-outline" onPress={() => askToSignIn("friends")} />
          <Button title={t("Create account")} variant="secondary" onPress={() => askToSignIn("friends", { mode: "signup" })} />
        </EmptyState>
      </View>
    );
  }
  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} onRetry={load} />
      </View>
    );
  if (!me || !data) return <Loading />;

  const relationButton = (u: UserOut) =>
    ({
      self: <Text style={styles.muted}>{t("You")}</Text>,
      friend: <Text style={[styles.muted, { color: colors.up }]}>{t("Friends")}</Text>,
      incoming: <Button title={t("Accept")} small onPress={() => act(() => acceptFriend(u.request_id!), t("You're friends now"))} />,
      outgoing: <Button title={t("Sent")} small variant="secondary" onPress={() => act(() => dropFriendRequest(u.request_id!), t("Request cancelled"))} />,
      none: <Button title={t("Add")} icon="person-add-outline" small onPress={() => act(() => requestFriend(u.handle), t("Friend request sent"))} />,
    })[u.relation];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {editing ? (
        <ProfileEditor
          me={me}
          onDone={(p) => {
            if (p) setMe(p);
            setEditing(false);
          }}
        />
      ) : (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar person={me} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{me.display_name}</Text>
            <Text style={styles.muted}>
              @{me.handle}
              {me.city ? ` · ${me.city}` : ""}
            </Text>
          </View>
          <Button title={t("Edit")} small variant="secondary" onPress={() => setEditing(true)} />
        </Card>
      )}

      <SearchField value={query} onChangeText={setQuery} placeholder={t("Find collectors by @handle or name")} />
      {results && (
        <ListGroup>
          {results.length === 0 ? (
            <Text style={[styles.muted, { padding: 14 }]}>{t("No one found. Ask your friend for their @handle.")}</Text>
          ) : (
            results.map((u, i) => <PersonRow key={u.handle} person={u} right={relationButton(u)} last={i === results.length - 1} />)
          )}
        </ListGroup>
      )}

      {data.incoming.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>{t("Requests · {n}", { n: data.incoming.length })}</SectionLabel>
          <ListGroup>
            {data.incoming.map((r, i) => (
              <PersonRow
                key={r.id}
                person={r.user}
                last={i === data.incoming.length - 1}
                right={
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <Button title={t("Accept")} small onPress={() => act(() => acceptFriend(r.id), t("You're friends now"))} />
                    <Button title="✕" small variant="secondary" onPress={() => act(() => dropFriendRequest(r.id), t("Request declined"))} />
                  </View>
                }
              />
            ))}
          </ListGroup>
        </View>
      )}

      <View style={{ gap: 8 }}>
        <SectionLabel>{t("Friends · {n}", { n: data.friends.length })}</SectionLabel>
        {data.friends.length === 0 ? (
          <Text style={styles.muted}>{t("No friends yet. Search for collectors above, or share your handle @{handle}.", { handle: me.handle })}</Text>
        ) : (
          <ListGroup>
            {data.friends.map((f, i) => (
              <PersonRow key={f.handle} person={f} last={i === data.friends.length - 1} />
            ))}
          </ListGroup>
        )}
      </View>

      {data.outgoing.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>{t("Sent · {n}", { n: data.outgoing.length })}</SectionLabel>
          <ListGroup>
            {data.outgoing.map((r, i) => (
              <PersonRow
                key={r.id}
                person={r.user}
                last={i === data.outgoing.length - 1}
                right={<Button title={t("Cancel")} small variant="secondary" onPress={() => act(() => dropFriendRequest(r.id), t("Request cancelled"))} />}
              />
            ))}
          </ListGroup>
        </View>
      )}
    </ScrollView>
  );
}

function ProfileEditor({ me, onDone }: { me: Profile; onDone: (p: Profile | null) => void }) {
  const [handle, setHandle] = useState(me.handle);
  const [name, setName] = useState(me.display_name);
  const [city, setCity] = useState(me.city ?? "");
  const [bio, setBio] = useState(me.bio ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const p = await updateMyProfile({ handle: handle.trim().replace(/^@/, "").toLowerCase(), display_name: name.trim(), city: city.trim() || null, bio: bio.trim() || null });
      toast(t("Profile saved"));
      onDone(p);
    } catch (e) {
      setError(e instanceof ApiError ? (e.code === "handle_taken" ? t("This handle is taken. Try another one.") : e.message) : t("Couldn't save."));
    } finally {
      setSaving(false);
    }
  }

  const input = (value: string, onChange: (text: string) => void, placeholder: string, extra: object = {}) => (
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.faint} style={styles.input} autoCorrect={false} {...extra} />
  );

  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.h3}>{t("Your public profile")}</Text>
      <SectionLabel>{t("Handle")}</SectionLabel>
      {input(handle, setHandle, "ash.ketchum", { autoCapitalize: "none", maxLength: 30 })}
      <Text style={[styles.muted, { fontSize: 12 }]}>{t("3–30 characters: letters, numbers, dots and underscores. Friends find you by it.")}</Text>
      <SectionLabel>{t("Name")}</SectionLabel>
      {input(name, setName, t("Your name"), { maxLength: 60 })}
      <SectionLabel>{t("City")}</SectionLabel>
      {input(city, setCity, t("Warsaw"), { maxLength: 80 })}
      <SectionLabel>{t("About")}</SectionLabel>
      {input(bio, setBio, t("Collecting vintage holos, trading SV chase cards"), { maxLength: 200, multiline: true })}
      {error && <ErrorBox message={error} />}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button title={t("Cancel")} variant="secondary" style={{ flex: 1 }} onPress={() => onDone(null)} />
        <Button title={t("Save")} style={{ flex: 1 }} loading={saving} onPress={save} />
      </View>
    </Card>
  );
}
