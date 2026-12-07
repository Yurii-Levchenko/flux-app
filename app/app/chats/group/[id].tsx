// Деталі групового чату (тап по шапці чату): фото, назва, учасники, додати людей, прибрати (лише адмін), вийти.
// Фото, назву й людей міняє будь-хто з учасників — як у Telegram за замовчуванням.
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import {
  ApiError,
  addChatMembers,
  getChat,
  getFriends,
  getMyProfile,
  leaveChat,
  removeChatAvatar,
  removeChatMember,
  renameChat,
  setChatAvatar,
} from "../../../src/api";
import { refreshUnreadChats } from "../../../src/chats";
import { t, tn } from "../../../src/i18n";
import { ChatAvatar, PersonRow, usePeopleSearch } from "../../../src/people";
import { SheetModal } from "../../../src/Sheet";
import { toast } from "../../../src/toast";
import type { Chat, Profile } from "../../../src/types";
import {
  Button,
  ErrorBox,
  IconButton,
  ListGroup,
  ListRow,
  Loading,
  Pill,
  SearchField,
  SectionLabel,
  colors,
  confirmAction,
  fonts,
  styles,
} from "../../../src/ui";

const MAX_MEMBERS = 20; // разом зі мною, як у бекенді
// Кольори іконок рядків — ті самі, що в Settings.
const TINT = { blue: "#4A7FE0", green: "#2F9E6E", purple: "#8E6CE0" };
const HERO = 76;

const failed = (e: unknown) => toast(e instanceof ApiError ? e.message : t("Something went wrong."));

function SheetTitle({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", padding: 14 }}>
      <Text style={styles.h3}>{title}</Text>
      <View style={{ position: "absolute", right: 14 }}>
        <IconButton icon="close" label={t("Close")} onPress={onClose} />
      </View>
    </View>
  );
}

function RenameSheet({ chat, visible, onClose, onSaved }: { chat: Chat; visible: boolean; onClose: () => void; onSaved: (c: Chat) => void }) {
  const [title, setTitle] = useState(chat.title);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) setTitle(chat.title);
  }, [visible, chat.title]);

  const clean = title.trim().replace(/\s+/g, " ");
  async function save() {
    setBusy(true);
    try {
      onSaved(await renameChat(chat.id, clean));
      onClose();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal visible={visible} onClose={onClose} header={<SheetTitle title={t("Rename group")} onClose={onClose} />}>
      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={t("Group name")}
          placeholderTextColor={colors.faint}
          maxLength={80}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => clean && clean !== chat.title && save()}
          style={styles.input}
        />
        <Button title={t("Save")} onPress={save} loading={busy} disabled={!clean || clean === chat.title} />
      </View>
    </SheetModal>
  );
}

function AddMembersSheet({ chat, visible, onClose, onAdded }: { chat: Chat; visible: boolean; onClose: () => void; onAdded: (c: Chat) => void }) {
  const [friends, setFriends] = useState<Profile[] | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Profile[]>([]);
  const [busy, setBusy] = useState(false);
  const results = usePeopleSearch(query);

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setPicked([]);
    getFriends().then((f) => setFriends(f.friends), () => setFriends([]));
  }, [visible]);

  const inGroup = new Set(chat.members.map((m) => m.handle));
  const list = (results ?? friends ?? []).filter((p) => !inGroup.has(p.handle));
  const room = MAX_MEMBERS - chat.members.length - 1;
  const isPicked = (p: Profile) => picked.some((x) => x.handle === p.handle);
  const toggle = (p: Profile) => {
    if (isPicked(p)) setPicked((prev) => prev.filter((x) => x.handle !== p.handle));
    else if (picked.length < room) setPicked((prev) => [...prev, p]);
    else toast(t("A group can have up to {n} people", { n: MAX_MEMBERS }));
  };

  async function add() {
    setBusy(true);
    try {
      onAdded(await addChatMembers(chat.id, picked.map((p) => p.handle)));
      toast(tn(picked.length, "Added {n} person", "Added {n} people"));
      onClose();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal visible={visible} onClose={onClose} header={<SheetTitle title={t("Add members")} onClose={onClose} />} style={{ height: "88%" }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <SearchField value={query} onChangeText={setQuery} placeholder={t("Find collectors by @handle or name")} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <SectionLabel>{results ? t("Search results") : t("Friends")}</SectionLabel>
        {!friends && !results ? (
          <Loading />
        ) : list.length === 0 ? (
          <Text style={styles.muted}>
            {results ? t("No one found. Ask your friend for their @handle.") : t("All your friends are already here. Search any collector by @handle or name.")}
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
      <View style={{ paddingHorizontal: 16 }}>
        <Button
          title={picked.length ? tn(picked.length, "Add {n} person", "Add {n} people") : t("Pick who to add")}
          icon="person-add-outline"
          disabled={!picked.length}
          loading={busy}
          onPress={add}
        />
      </View>
    </SheetModal>
  );
}

export default function GroupInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [chat, setChat] = useState<Chat | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [sheet, setSheet] = useState<"rename" | "add" | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(() => {
    setError(null);
    getChat(id).then(setChat, (e) => {
      const gone = e instanceof ApiError && e.status === 404;
      setMissing(gone);
      setError(gone ? t("This chat doesn't exist or you left it.") : t("Couldn't load the chat."));
    });
    getMyProfile().then(setMe, () => undefined);
  }, [id]);
  useFocusEffect(load);

  async function remove(p: Profile) {
    const ok = await confirmAction(t("Remove {name} from the group?", { name: p.display_name }), t("They won't see new messages in this group."), t("Remove"));
    if (!ok) return;
    try {
      setChat(await removeChatMember(id, p.handle));
      toast(t("{name} was removed", { name: p.display_name }));
    } catch (e) {
      failed(e);
    }
  }

  async function pickPhoto() {
    if (uploading) return;
    // Квадратна рамка на телефоні; у вебі обрізки немає — сервер обріже по центру.
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    const asset = !res.canceled ? res.assets?.[0] : undefined;
    if (!asset) return;
    setUploading(true);
    try {
      setChat(await setChatAvatar(id, asset));
      toast(t("Group photo updated"));
    } catch (e) {
      failed(e);
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    if (!(await confirmAction(t("Remove the group photo?"), t("Everyone in the group will see the member avatars instead."), t("Remove")))) return;
    try {
      setChat(await removeChatAvatar(id));
    } catch (e) {
      failed(e);
    }
  }

  async function leave() {
    if (!(await confirmAction(t("Leave the group?"), t("You won't get new messages from this chat."), t("Leave")))) return;
    try {
      await leaveChat(id);
      refreshUnreadChats();
      toast(t("You left the chat"));
      router.dismissTo("/chats");
    } catch (e) {
      failed(e);
    }
  }

  if (error)
    return (
      <View style={[styles.screen, styles.content]}>
        <ErrorBox message={error} onRetry={missing ? undefined : load} />
        {missing && <Button title={t("All chats")} variant="secondary" icon="chatbubbles-outline" onPress={() => router.dismissTo("/chats")} />}
      </View>
    );
  if (!chat) return <Loading />;

  // Я — першим, далі адмін, далі решта в порядку вступу.
  const people = [...(me ? [me] : []), ...chat.members.filter((m) => m.handle === chat.admin), ...chat.members.filter((m) => m.handle !== chat.admin)];
  const total = chat.members.length + 1;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={{ alignItems: "center", gap: 6, paddingVertical: 8 }}>
        <Pressable
          onPress={pickPhoto}
          disabled={uploading}
          accessibilityRole="button"
          accessibilityLabel={chat.avatar_url ? t("Change group photo") : t("Set group photo")}
          style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
        >
          <ChatAvatar chat={chat} size={HERO} />
          {uploading && (
            <View
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: HERO / 2,
                backgroundColor: "rgba(0,0,0,0.45)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ActivityIndicator color="#FFFFFF" />
            </View>
          )}
          {/* Значок камери: фото групи міняється тапом по аватару, як у месенджерах. */}
          <View
            style={{
              position: "absolute",
              right: -2,
              bottom: -2,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: colors.hero,
              borderWidth: 2,
              borderColor: colors.bg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="camera" size={14} color="#FFFFFF" />
          </View>
        </Pressable>
        <Text style={[styles.h2, { textAlign: "center", marginTop: 6 }]} numberOfLines={2}>
          {chat.title}
        </Text>
        <Text style={styles.muted}>{tn(total, "{n} member", "{n} members")}</Text>
      </View>

      <ListGroup>
        <ListRow
          icon="camera-outline"
          tint={TINT.purple}
          label={chat.avatar_url ? t("Change group photo") : t("Set group photo")}
          onPress={uploading ? undefined : pickPhoto}
        />
        {chat.avatar_url && <ListRow icon="trash-outline" tint={colors.danger} label={t("Remove photo")} onPress={removePhoto} />}
        <ListRow icon="create-outline" tint={TINT.blue} label={t("Rename group")} onPress={() => setSheet("rename")} />
        <ListRow
          icon="person-add-outline"
          tint={TINT.green}
          label={t("Add members")}
          value={total >= MAX_MEMBERS ? t("Group is full") : undefined}
          onPress={total >= MAX_MEMBERS ? undefined : () => setSheet("add")}
          last
        />
      </ListGroup>

      <SectionLabel count={total}>{t("Members")}</SectionLabel>
      <ListGroup>
        {people.map((p, i) => {
          const mine = p.handle === me?.handle;
          const admin = p.handle === chat.admin;
          return (
            <PersonRow
              key={p.handle}
              person={p}
              last={i === people.length - 1}
              onPress={() => router.push(mine ? "/profile" : `/user/${p.handle}`)}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {admin && <Pill label={t("Admin")} tone="gold" />}
                  {mine && <Pill label={t("You")} tone="muted" />}
                  {chat.can_manage && !mine ? (
                    <Pressable
                      onPress={() => remove(p)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={t("Remove {name} from the group", { name: p.display_name })}
                      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, padding: 4 })}
                    >
                      <Ionicons name="remove-circle-outline" size={22} color={colors.danger} />
                    </Pressable>
                  ) : (
                    !mine && <Ionicons name="chevron-forward" size={16} color={colors.faint} />
                  )}
                </View>
              }
            />
          );
        })}
      </ListGroup>
      {!chat.can_manage && (
        <Text style={[styles.muted, { fontSize: 13, paddingHorizontal: 4 }]}>{t("Only the admin can remove members. Anyone can change the photo, rename the group or add people.")}</Text>
      )}

      <Button title={t("Leave the group")} variant="danger" icon="exit-outline" onPress={leave} style={{ marginTop: 8 }} />

      <RenameSheet chat={chat} visible={sheet === "rename"} onClose={() => setSheet(null)} onSaved={setChat} />
      <AddMembersSheet chat={chat} visible={sheet === "add"} onClose={() => setSheet(null)} onAdded={setChat} />
    </ScrollView>
  );
}
