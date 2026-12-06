// Розмова: бульбашки (мої праворуч), у групі — ім'я автора; нові повідомлення підтягуються опитуванням,
// старіші — при гортанні вгору. Відкритий чат позначається прочитаним.
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, getChat, getMessages, leaveChat, markChatRead, sendMessage } from "../../src/api";
import { askToSignIn } from "../../src/authGate";
import { refreshUnreadChats } from "../../src/chats";
import { locale, t, tn } from "../../src/i18n";
import { Avatar, ChatAvatar } from "../../src/people";
import { toast } from "../../src/toast";
import type { Chat, ChatMessage } from "../../src/types";
import { Button, ErrorBox, HeaderAction, IconButton, Loading, colors, confirmAction, fonts, isDark, styles } from "../../src/ui";

const POLL_MS = 4000;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toDateString();

function dayTitle(iso: string): string {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return t("Today");
  if (days === 1) return t("Yesterday");
  return new Date(iso).toLocaleDateString(locale(), { weekday: "long", month: "short", day: "numeric" });
}

function Bubble({ m, group, showName, showDay }: { m: ChatMessage; group: boolean; showName: boolean; showDay: boolean }) {
  const mineBg = isDark ? "#3B6BD0" : colors.navy;
  return (
    <View style={{ gap: 4, paddingVertical: 2 }}>
      {showDay && <Text style={[styles.muted, { alignSelf: "center", fontSize: 12, marginVertical: 8 }]}>{dayTitle(m.created_at)}</Text>}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, justifyContent: m.mine ? "flex-end" : "flex-start" }}>
        {!m.mine && showName && (
          <Pressable onPress={() => router.push(`/user/${m.sender.handle}`)}>
            <Avatar person={m.sender} size={28} />
          </Pressable>
        )}
        {!m.mine && group && !showName && <View style={{ width: 28 }} />}
        <View
          style={{
            maxWidth: "78%",
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 18,
            borderBottomRightRadius: m.mine ? 6 : 18,
            borderBottomLeftRadius: m.mine ? 18 : 6,
            backgroundColor: m.mine ? mineBg : colors.surface,
            borderWidth: m.mine ? 0 : 1,
            borderColor: colors.border,
          }}
        >
          {!m.mine && showName && <Text style={{ color: colors.navy, fontFamily: fonts.bold, fontSize: 13 }}>{m.sender.display_name}</Text>}
          <Text style={[styles.body, { color: m.mine ? "#FFFFFF" : colors.text, lineHeight: 21 }]}>{m.body}</Text>
          <Text style={{ alignSelf: "flex-end", fontSize: 11, fontFamily: fonts.semibold, color: m.mine ? "rgba(255,255,255,0.7)" : colors.faint }}>{timeOf(m.created_at)}</Text>
        </View>
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false); // 404: повтор не допоможе — ведемо до списку чатів
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);

  const append = useCallback((items: ChatMessage[]) => {
    if (!items.length) return;
    setMessages((prev) => {
      const known = new Set((prev ?? []).map((m) => m.id));
      const merged = [...(prev ?? []), ...items.filter((m) => !known.has(m.id))];
      lastId.current = Math.max(lastId.current, ...merged.map((m) => m.id));
      return merged;
    });
  }, []);

  const read = useCallback(() => {
    markChatRead(id).then(refreshUnreadChats, () => undefined);
  }, [id]);

  const load = useCallback(() => {
    setError(null);
    Promise.all([getChat(id), getMessages(id)]).then(
      ([c, page]) => {
        setChat(c);
        lastId.current = Math.max(0, ...page.items.map((m) => m.id));
        setMessages(page.items);
        setHasMore(page.has_more);
        read();
      },
      (e) => {
        // Посилання на чат відкрив гість — показуємо вхід з поясненням, а не «не вдалося завантажити».
        if (e instanceof ApiError && e.code === "account_required") return askToSignIn("chats", { replace: true });
        const gone = e instanceof ApiError && e.status === 404;
        setMissing(gone);
        setError(gone ? t("This chat doesn't exist or you left it.") : t("Couldn't load the chat."));
      },
    );
  }, [id, append, read]);
  useFocusEffect(load);

  // Опитування нових повідомлень, поки екран відкритий.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!chat) return;
      getMessages(id, { after_id: lastId.current }).then((page) => {
        append(page.items);
        if (page.items.some((m) => !m.mine)) read();
      }, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, chat, append, read]);

  async function older() {
    if (!hasMore || loadingOlder || !messages?.length) return;
    setLoadingOlder(true);
    try {
      const page = await getMessages(id, { before_id: messages[0].id });
      setMessages((prev) => [...page.items, ...(prev ?? [])]);
      setHasMore(page.has_more);
    } catch {
      // спробуємо при наступному гортанні
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      append([await sendMessage(id, body)]);
      setText("");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't send the message."));
    } finally {
      setSending(false);
    }
  }

  async function leave() {
    if (!(await confirmAction(t("Leave the group?"), t("You won't get new messages from this chat."), t("Leave")))) return;
    try {
      await leaveChat(id);
      toast(t("You left the chat"));
      router.back();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Something went wrong."));
    }
  }

  const direct = chat && !chat.is_group ? chat.members[0] : null;
  const header = (
    <Stack.Screen
      options={{
        headerTitle: chat
          ? () => (
              <Pressable
                onPress={() => (direct ? router.push(`/user/${direct.handle}`) : undefined)}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 240 }}
              >
                <ChatAvatar chat={chat} size={30} />
                <View style={{ flexShrink: 1 }}>
                  <Text style={[styles.body, { fontFamily: fonts.extrabold }]} numberOfLines={1}>
                    {chat.title}
                  </Text>
                  <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={1}>
                    {direct ? `@${direct.handle}` : tn(chat.members.length + 1, "{n} member", "{n} members")}
                  </Text>
                </View>
              </Pressable>
            )
          : "",
        headerRight: chat?.is_group
          ? () => (
              <HeaderAction>
                <IconButton icon="exit-outline" label={t("Leave the group")} onPress={leave} />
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
        <ErrorBox message={error} onRetry={missing ? undefined : load} />
        {missing && <Button title={t("All chats")} variant="secondary" icon="chatbubbles-outline" onPress={() => router.replace("/chats")} />}
      </View>
    );
  if (!chat || !messages) return <Loading />;

  const newestFirst = [...messages].reverse();
  return (
    <KeyboardAvoidingView style={[styles.screen, { flex: 1 }]} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top + 44}>
      {header}
      {/* На широкому екрані (браузер на комп'ютері) чат — колонкою, як решта екранів, а не на всю ширину. */}
      <View style={{ flex: 1, width: "100%", maxWidth: 640, alignSelf: "center" }}>
      <FlatList
        inverted
        data={newestFirst}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: 12, gap: 4, flexGrow: 1 }}
        onEndReached={older}
        onEndReachedThreshold={0.3}
        ListFooterComponent={loadingOlder ? <ActivityIndicator color={colors.muted} style={{ margin: 12 }} /> : undefined}
        ListEmptyComponent={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24, transform: [{ scaleY: -1 }] }}>
            <Ionicons name="chatbubbles-outline" size={36} color={colors.faint} />
            <Text style={[styles.muted, { textAlign: "center" }]}>
              {direct ? t("Say hi to {name} — ask about a trade or meet up at an event.", { name: direct.display_name }) : t("Say hi to the group!")}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const prev = newestFirst[index + 1]; // старіше повідомлення
          return (
            <Bubble
              m={item}
              group={chat.is_group}
              showName={chat.is_group && (!prev || prev.sender.handle !== item.sender.handle || dayOf(prev.created_at) !== dayOf(item.created_at))}
              showDay={!prev || dayOf(prev.created_at) !== dayOf(item.created_at)}
            />
          );
        }}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 8,
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 12),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.bg,
        }}
      >
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t("Message")}
          placeholderTextColor={colors.faint}
          multiline
          maxLength={2000}
          style={[styles.input, { flex: 1, maxHeight: 120, paddingVertical: 10, borderRadius: 20 }]}
          onKeyPress={(e) => {
            // У вебі Enter надсилає, Shift+Enter — новий рядок.
            const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === "web" && ev.key === "Enter" && !ev.shiftKey) {
              (e as unknown as { preventDefault?: () => void }).preventDefault?.();
              send();
            }
          }}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          accessibilityRole="button"
          accessibilityLabel={t("Send")}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isDark ? "#3B6BD0" : colors.navy,
            opacity: !text.trim() || sending ? 0.4 : pressed ? 0.75 : 1,
          })}
        >
          {sending ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="arrow-up" size={22} color="#FFFFFF" />}
        </Pressable>
      </View>
      </View>
    </KeyboardAvoidingView>
  );
}
