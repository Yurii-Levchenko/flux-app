// Новий анонс для гостей івенту (лише організатори): заголовок за бажанням і текст.
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput } from "react-native";

import { ApiError, createAnnouncement } from "../../../src/api";
import { t } from "../../../src/i18n";
import { toast } from "../../../src/toast";
import { Button, colors, fonts, styles } from "../../../src/ui";

export default function Announce() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  async function post() {
    setSending(true);
    try {
      await createAnnouncement(id, { title: title.trim() || null, body });
      toast(t("Announcement posted"));
      router.back();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Couldn't post the announcement."));
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={[styles.screen, { flex: 1 }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { gap: 12, paddingBottom: 40 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.muted}>{t("Everyone who's going or interested will see it on the event page.")}</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={t("Title (optional)")}
          placeholderTextColor={colors.faint}
          maxLength={120}
          style={[styles.input, { fontFamily: fonts.bold }]}
        />
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder={t("What do guests need to know?")}
          placeholderTextColor={colors.faint}
          maxLength={4000}
          multiline
          autoFocus
          style={[styles.input, { minHeight: 180, textAlignVertical: "top" }]}
        />
        <Button title={t("Post announcement")} icon="megaphone-outline" loading={sending} disabled={!body.trim()} onPress={post} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
