// Сканер: камера на весь екран з рамкою, затвор, вибір фото з галереї, результат розпізнавання.
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, scanCard, warmUp, type PhotoAsset } from "../src/api";
import { t, tk } from "../src/i18n";
import { SHOW_SOON, comingSoon, toast } from "../src/toast";
import type { ScanResponse } from "../src/types";
import { Button, ErrorBox, Pill, colors, fonts, styles } from "../src/ui";

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7, // менший файл — швидше завантаження і дешевший скан
};

type Mode = "scan" | "bulk";

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [mode, setMode] = useState<Mode>("scan");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(warmUp, []);

  async function run(asset: PhotoAsset) {
    setPhoto(asset.uri);
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      setResult(await scanCard(asset));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not scan the card. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function shoot() {
    if (!camera.current || busy) return;
    const pic = await camera.current.takePictureAsync({ quality: 0.7 }).catch(() => null);
    if (pic) await run({ uri: pic.uri, mimeType: "image/jpeg", fileName: "card.jpg" });
  }

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    if (!res.canceled && res.assets?.[0]) await run(res.assets[0]);
  }

  function reset() {
    setPhoto(null);
    setResult(null);
    setError(null);
  }

  const showSheet = busy || result || error;
  const granted = permission?.granted;

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1426" }}>
      {granted && !photo && (
        <CameraView
          ref={camera}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          facing="back"
          enableTorch={torch}
          onCameraReady={() => setReady(true)}
        />
      )}
      {photo && <Image source={{ uri: photo }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" />}

      {/* Верхня панель */}
      <View style={{ position: "absolute", top: insets.top + 10, left: 16, right: 16, flexDirection: "row", gap: 10 }}>
        <RoundButton icon="close" label={t("Close scanner")} onPress={() => router.back()} />
        <RoundButton icon="help" label={t("Scanning tips")} onPress={() => toast(t(TIPS))} />
        <View style={{ flex: 1 }} />
        {Platform.OS !== "web" && <RoundButton icon={torch ? "flash" : "flash-outline"} label={t("Toggle flash")} onPress={() => setTorch((on) => !on)} />}
      </View>

      {/* Рамка під картку */}
      {!showSheet && (
        <View pointerEvents="none" style={{ position: "absolute", top: "16%", bottom: "30%", left: "12%", right: "12%" }}>
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <View key={c} style={[cornerBase, corner[c]]} />
          ))}
          <View style={{ position: "absolute", bottom: -36, alignSelf: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: !granted ? colors.faint : ready ? colors.up : colors.gold }} />
              <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 12 }}>
                {granted ? (ready ? t("Ready") : t("Starting camera…")) : t("Camera is off")}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Немає доступу до камери */}
      {permission && !granted && !photo && (
        <View style={{ position: "absolute", top: "30%", left: 24, right: 24, alignItems: "center", gap: 12 }}>
          <Ionicons name="camera-outline" size={42} color={colors.cream} />
          <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 18, textAlign: "center" }}>{t("Let Mintbinder see your card")}</Text>
          <Text style={{ color: colors.steel, fontFamily: fonts.semibold, textAlign: "center" }}>
            {t("We only use the camera while you scan. Photos are never stored.")}
          </Text>
          <Button title={t("Allow camera")} variant="gold" onPress={requestPermission} />
        </View>
      )}

      {/* Нижня панель: режим, затвор, галерея */}
      {!showSheet && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 24, alignItems: "center", gap: 18 }}>
          {SHOW_SOON && <View style={{ flexDirection: "row", backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 999, padding: 3 }}>
            {(["scan", "bulk"] as Mode[]).map((m) => (
              <Pressable
                key={m}
                onPress={() => (m === "bulk" ? comingSoon(t("Bulk scan")) : setMode(m))}
                style={{ paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999, backgroundColor: mode === m ? "#FFFFFF" : "transparent" }}
              >
                <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: mode === m ? "#122F5F" : "#FFFFFF" }}>
                  {m === "scan" ? t("Scan") : t("Bulk")}
                </Text>
              </Pressable>
            ))}
          </View>}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "80%", maxWidth: 360 }}>
            <RoundButton icon="images-outline" label={t("Choose from photos")} onPress={pickPhoto} big />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Take photo")}
              onPress={granted ? shoot : pickPhoto}
              style={({ pressed }) => [
                { width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
                pressed && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.gold }} />
            </Pressable>
            <View style={{ width: 48, alignItems: "center" }}>
              <Pill label={t("Free")} tone="gold" />
            </View>
          </View>
        </View>
      )}

      {/* Результат */}
      {showSheet && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "78%", backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
            {busy && (
              <View style={{ alignItems: "center", gap: 10, paddingVertical: 24 }}>
                <ActivityIndicator size="large" color={colors.navy} />
                <Text style={styles.h3}>{t("Reading your card…")}</Text>
                <Text style={[styles.muted, { textAlign: "center" }]}>{t("The first scan after a break can take up to a minute.")}</Text>
              </View>
            )}
            {error && <ErrorBox message={error} />}
            {result && <ScanResult result={result} />}
            {!busy && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button title={t("Scan again")} icon="scan" variant="gold" onPress={reset} style={{ flex: 1 }} />
                <Button title={t("Photos")} icon="images-outline" variant="secondary" onPress={pickPhoto} style={{ flex: 1 }} />
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const TIPS = tk(
  "Tips: lay the card on a plain dark surface, fill the frame, avoid glare on holo cards. Take the card out of a thick top-loader if it's blurry.",
);

function ScanResult({ result }: { result: ScanResponse }) {
  const r = result.reading;
  const low = r.confidence < 0.6;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.muted}>{t("We read")}</Text>
        <Text style={styles.h2}>
          {r.name ?? t("Unknown card")}
          {r.number ? ` · ${r.number}` : ""}
        </Text>
        {r.name_en && r.name_en !== r.name && <Text style={styles.body}>{r.name_en}</Text>}
        <Text style={styles.muted}>
          {[r.set_name, r.year, r.is_graded ? `${r.grade_company} ${r.grade}` : null].filter(Boolean).join(" · ")}
        </Text>
        {low && <Text style={[styles.body, { color: colors.warn }]}>{t("Not sure about this one — pick the right card below or retake the photo.")}</Text>}
        {result.mock && <Text style={[styles.body, { color: colors.warn }]}>{t("Demo mode: the server returns a sample card.")}</Text>}
      </View>
      <Text style={styles.h3}>{result.candidates.length ? t("Which card is it?") : t("No matches in the catalog")}</Text>
      {result.candidates.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => router.replace({ pathname: "/card/[id]", params: c.lang === "ja" ? { id: c.id, lang: "ja" } : { id: c.id } })}
          style={({ pressed }) => [styles.card, { flexDirection: "row", gap: 12, alignItems: "center" }, pressed && { opacity: 0.75 }]}
        >
          {c.image && <Image source={{ uri: c.image }} style={{ width: 52, height: 72, borderRadius: 4 }} contentFit="cover" />}
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{c.name}</Text>
            <Text style={styles.muted}>{[c.lang === "ja" ? t("Japanese card") : null, c.set_name, c.number && `#${c.number}`].filter(Boolean).join(" · ")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
      ))}
    </>
  );
}

function RoundButton({ icon, label, onPress, big }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; big?: boolean }) {
  const size = big ? 48 : 40;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Ionicons name={icon} size={big ? 22 : 20} color="#FFFFFF" />
    </Pressable>
  );
}

const cornerBase = { position: "absolute" as const, width: 36, height: 36, borderColor: colors.cream };
const corner = {
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 },
};
