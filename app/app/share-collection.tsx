// «Поділитися колекцією»: картинка «Моя колекція коштує $X» (ICE 270) і системне «Поділитися».
// Телефон: знімок картинки → PNG-файл → шторка «Поділитися» (Instagram, Telegram, Фото…).
// Веб: PNG через html2canvas → Web Share API з файлом, а якщо браузер не вміє — завантаження файлу.
import * as Sharing from "expo-sharing";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, View, type ViewInstance } from "react-native";
import { captureRef } from "react-native-view-shot";

import { getMyProfile } from "../src/api";
import { useCollection } from "../src/collection";
import { price, useMoney } from "../src/currency";
import { t } from "../src/i18n";
import { SHARE_HEIGHT, SHARE_WIDTH, ShareCard, topCards } from "../src/ShareCard";
import { useSession } from "../src/supabase";
import { toast } from "../src/toast";
import { Button, EmptyState, ErrorBox, Loading, styles } from "../src/ui";

const WEB_APP = "https://mintbinder-web.onrender.com";
const FILE_NAME = "mintbinder-collection.png";

export default function ShareCollection() {
  useMoney(); // перемалювати, коли зміниться валюта або курс
  const { data, error, refresh } = useCollection();
  const session = useSession();
  const [handle, setHandle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shot = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!data) refresh();
  }, [data, refresh]);

  useEffect(() => {
    // Нік — лише з акаунтом; гість ділиться без підпису.
    if (session) getMyProfile().then((p) => setHandle(p.handle), () => setHandle(null));
    else setHandle(null);
  }, [session]);

  if (error && !data) return <View style={[styles.screen, styles.content]}><ErrorBox message={error} onRetry={refresh} /></View>;
  if (!data) return <View style={[styles.screen, { justifyContent: "center" }]}><Loading /></View>;

  if (data.cards_count === 0) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <EmptyState art="binder" title={t("Nothing to share yet")} text={t("Add cards to your collection, and we'll make a picture of what it's worth.")}>
          <Button title={t("Add a card")} icon="add" onPress={() => router.push("/search")} />
        </EmptyState>
      </ScrollView>
    );
  }

  const total = price(data.total_value, data.currency, false);
  const cost = data.total_cost ?? 0;
  const pnlPct = data.pnl !== null && cost > 0 ? (data.pnl / cost) * 100 : null;
  const pnl = data.pnl !== null && pnlPct !== null ? `${data.pnl >= 0 ? "+" : "−"}${price(Math.abs(data.pnl), data.currency, false)}` : null;
  const message = t("My collection is worth {value}. Check yours with Mintbinder: {url}", { value: total, url: WEB_APP });

  async function share() {
    if (!shot.current) return;
    setBusy(true);
    try {
      if (Platform.OS === "web") await shareOnWeb(shot.current, message);
      else {
        const uri = await captureRef(shot, { format: "png", quality: 1, result: "tmpfile", width: SHARE_WIDTH * 3, height: SHARE_HEIGHT * 3 });
        if (!(await Sharing.isAvailableAsync())) return toast(t("Sharing isn't available on this device."));
        await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: t("Share your collection") });
      }
    } catch {
      toast(t("Could not create the picture. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { alignItems: "center" }]}>
      <Text style={[styles.muted, { textAlign: "center", maxWidth: 320 }]}>
        {t("A picture of your collection for Instagram, Telegram or a group chat.")}
      </Text>
      {/* Кути заокруглені лише в прев'ю: у PNG вони були б білими. collapsable={false} — інакше Android
          прибирає View з нативного дерева і знімок не вийде. */}
      <View style={{ borderRadius: 28, overflow: "hidden" }}>
        <View ref={shot} collapsable={false}>
          <ShareCard total={total} cards={data.cards_count} pnl={pnl} pnlPct={pnlPct} top={topCards(data.items)} handle={handle} />
        </View>
      </View>
      <View style={{ alignSelf: "stretch", gap: 10 }}>
        <Button title={t("Share picture")} icon="share-outline" variant="gold" onPress={share} loading={busy} />
        {data.unpriced_items > 0 && (
          <Text style={[styles.muted, { textAlign: "center", fontSize: 12 }]}>
            {t("Cards without a price aren't counted in the total.")}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

/** Веб: PNG → системне «Поділитися» з файлом (телефонні браузери) або завантаження (комп'ютер). */
async function shareOnWeb(view: ViewInstance, text: string): Promise<void> {
  const dataUrl = await captureRef(view, { format: "png", quality: 1, result: "data-uri" });
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], FILE_NAME, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return; // людина закрила шторку
    }
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = FILE_NAME;
  a.click();
  toast(t("Picture saved to Downloads."));
}
