// Сканер: камера на весь екран з рамкою, затвор, вибір фото з галереї, результат розпізнавання.
// Без тарифу — 3 безкоштовні скани (лічильник біля затвора), далі затвор і «Scan again» ведуть на пейвол.
// Тап по кадру — фокус у цю точку (кільце фокуса), щипок — зум: зблизька камера телефона не фокусується,
// тож краще тримати телефон далі й наблизити.
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, apiImage, scanCard, warmUp, type PhotoAsset } from "../src/api";
import { categoryLabel } from "../src/categories";
import { t, tk, tn } from "../src/i18n";
import { freeScansLeft, spendFreeScan } from "../src/plans";
import { usePrefs } from "../src/prefs";
import { SHOW_SOON, comingSoon, toast } from "../src/toast";
import type { Candidate, ScanResponse } from "../src/types";
import { Button, ErrorBox, Loading, Meta, Pill, colors, fonts, styles } from "../src/ui";
import { focusWebCameraAt, tuneWebCamera } from "../src/webCamera";

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7, // менший файл — швидше завантаження і дешевший скан
};

type Mode = "scan" | "bulk";

// Зум — частка максимального зуму камери (0…1). Більше половини — уже шум і тремтіння руки.
const MAX_ZOOM = 0.5;
// Скільки пікселів розведення пальців дає MAX_ZOOM: приблизно ширина екрана.
const PINCH_PX = 400;
const FOCUS_RING = 72;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(0, z));


/** Номер картки «як надруковано»: «4/102» → «#4/102», а «#123» лишаємо як є. */
function cardNo(n?: string | null): string | null {
  if (!n) return null;
  return n.startsWith("#") ? n : `#${n}`;
}

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [mode, setMode] = useState<Mode>("scan");
  const [photo, setPhoto] = useState<string | null>(null);
  const [sheetHeight, setSheetHeight] = useState(0); // фото над шторкою результату, а не під нею
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  const [autofocus, setAutofocus] = useState<"on" | "off">("off");
  const [focus, setFocus] = useState<{ x: number; y: number; key: number } | null>(null);
  const { width, height } = useWindowDimensions();
  const prefs = usePrefs();
  const free = prefs.plan === "free";
  const scansLeft = freeScansLeft(prefs);
  const toPaywall = () => router.replace({ pathname: "/pro", params: { from: "scan" } });

  useEffect(warmUp, []);

  // Кільце фокуса зникає за секунду.
  useEffect(() => {
    if (!focus) return;
    const timer = setTimeout(() => setFocus(null), 1100);
    return () => clearTimeout(timer);
  }, [focus]);

  function focusAt(x: number, y: number) {
    setFocus({ x, y, key: Date.now() });
    if (Platform.OS === "web") {
      focusWebCameraAt(x / width, y / height);
    } else {
      // iOS: "on" — сфокусуватись один раз зараз, потім назад у безперервний автофокус.
      setAutofocus("on");
      setTimeout(() => setAutofocus("off"), 1500);
    }
  }

  // PanResponder створюється один раз — актуальні значення беремо з ref.
  const latest = useRef({ zoom, focusAt });
  latest.current = { zoom, focusAt };
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const pinched = useRef(false);
  const gestures = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pinch.current = null;
        pinched.current = false;
      },
      onPanResponderMove: (e) => {
        const touches = e.nativeEvent.touches;
        if (touches.length < 2) return;
        const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!pinch.current) {
          pinch.current = { dist, zoom: latest.current.zoom };
          pinched.current = true;
          return;
        }
        setZoom(clampZoom(pinch.current.zoom + ((dist - pinch.current.dist) / PINCH_PX) * MAX_ZOOM));
      },
      onPanResponderRelease: (e, g) => {
        if (pinched.current || Math.abs(g.dx) > 12 || Math.abs(g.dy) > 12) return;
        latest.current.focusAt(e.nativeEvent.pageX, e.nativeEvent.pageY);
      },
    }),
  ).current;

  async function run(asset: PhotoAsset) {
    if (scansLeft <= 0) return toPaywall();
    setPhoto(asset.uri);
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      setResult(await scanCard(asset));
      spendFreeScan();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not scan the card. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function shoot() {
    if (scansLeft <= 0) return toPaywall();
    if (!camera.current || busy) return;
    const pic = await camera.current.takePictureAsync({ quality: 0.7 }).catch(() => null);
    if (pic) await run({ uri: pic.uri, mimeType: "image/jpeg", fileName: "card.jpg" });
  }

  async function pickPhoto() {
    if (scansLeft <= 0) return toPaywall();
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
  // Безкоштовні скани скінчились: не просимо камеру й не показуємо затвор, що тихо веде на пейвол, — кажемо прямо.
  const outOfScans = free && scansLeft <= 0 && !showSheet;

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1426" }}>
      {granted && !photo && !outOfScans && (
        <CameraView
          ref={camera}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          facing="back"
          enableTorch={torch}
          // У вебі expo-camera читає "on" як безперервний автофокус, а "off" — як ручний фокус.
          autofocus={Platform.OS === "web" ? "on" : autofocus}
          // У вебі expo-camera ігнорує zoom = 0, тож «без зуму» — найменше ненульове значення.
          zoom={Platform.OS === "web" ? Math.max(zoom, 0.0001) : zoom}
          onCameraReady={() => {
            setReady(true);
            tuneWebCamera();
          }}
        />
      )}
      {/* Фото з галереї — цілим (contain) у верхній частині над шторкою результату: на широкому екрані
          (браузер на компʼютері) cover розтягував його на весь екран і показував лише шматок картки. */}
      {photo && (
        <Image
          source={{ uri: photo }}
          style={{ position: "absolute", top: insets.top + 64, left: 16, right: 16, bottom: showSheet ? sheetHeight + 12 : insets.bottom + 16 }}
          contentFit="contain"
        />
      )}

      {/* Тап — фокус, щипок — зум. Під кнопками: вони рендеряться пізніше й лежать зверху. */}
      {granted && !photo && !(busy || result || error) && (
        <View {...gestures.panHandlers} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          {focus && (
            <View
              key={focus.key}
              pointerEvents="none"
              style={{
                position: "absolute",
                left: focus.x - FOCUS_RING / 2,
                top: focus.y - FOCUS_RING / 2,
                width: FOCUS_RING,
                height: FOCUS_RING,
                borderRadius: 12,
                borderWidth: 2,
                borderColor: colors.gold,
              }}
            />
          )}
        </View>
      )}

      {/* Верхня панель */}
      <View style={{ position: "absolute", top: insets.top + 10, left: 16, right: 16, flexDirection: "row", gap: 10 }}>
        <RoundButton icon="close" label={free ? t("See plans") : t("Close scanner")} onPress={free ? toPaywall : () => router.back()} />
        <RoundButton icon="help" label={t("Scanning tips")} onPress={() => toast(`${t(GAMES)} ${t(TIPS)}`)} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          {free && <Pill label={scansLeft > 0 ? tn(scansLeft, "{n} free scan left", "{n} free scans left") : t("No free scans left")} tone="gold" />}
        </View>
        {Platform.OS !== "web" && <RoundButton icon={torch ? "flash" : "flash-outline"} label={t("Toggle flash")} onPress={() => setTorch((on) => !on)} />}
      </View>

      {/* Рамка під картку */}
      {!showSheet && !outOfScans && (
        <View pointerEvents="none" style={{ position: "absolute", top: "16%", bottom: "30%", left: "12%", right: "12%" }}>
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <View key={c} style={[cornerBase, corner[c]]} />
          ))}
          <View style={{ position: "absolute", bottom: -36, alignSelf: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: !granted ? colors.faint : ready ? colors.up : colors.gold }} />
              <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 12 }}>
                {granted ? (ready ? t("Tap to focus, pinch to zoom") : t("Starting camera…")) : t("Camera is off")}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Немає доступу до камери */}
      {permission && !granted && !photo && !outOfScans && (
        <View style={{ position: "absolute", top: "30%", left: 24, right: 24, alignItems: "center", gap: 12 }}>
          <Ionicons name="camera-outline" size={42} color={colors.cream} />
          <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 18, textAlign: "center" }}>{t("Let Mintbinder see your card")}</Text>
          <Text style={{ color: colors.steel, fontFamily: fonts.semibold, textAlign: "center" }}>
            {t("We only use the camera while you scan. Photos are never stored.")}
          </Text>
          <Button title={t("Allow camera")} variant="gold" onPress={requestPermission} />
        </View>
      )}

      {/* Скани скінчились */}
      {outOfScans && (
        <View style={{ position: "absolute", top: "26%", left: 24, right: 24, alignItems: "center", gap: 12 }}>
          <Ionicons name="diamond" size={42} color={colors.gold} />
          <Text style={{ color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 20, textAlign: "center" }}>{t("No free scans left")}</Text>
          <Text style={{ color: colors.steel, fontFamily: fonts.semibold, textAlign: "center" }}>
            {t("Basic adds unlimited scans, PSA 9 & 10 prices and grading advice. Try it free for 7 days.")}
          </Text>
          <Button title={t("Try Basic free for 7 days")} icon="diamond" variant="gold" onPress={toPaywall} style={{ alignSelf: "stretch" }} />
        </View>
      )}

      {/* Нижня панель: режим, затвор, галерея */}
      {!showSheet && !outOfScans && (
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
          {zoom > 0.01 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Reset zoom")}
              onPress={() => setZoom(0)}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
            >
              <Ionicons name="contract-outline" size={14} color="#FFFFFF" />
              <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 12 }}>{t("Reset zoom")}</Text>
            </Pressable>
          )}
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
            <View style={{ width: 48 }} />
          </View>
        </View>
      )}

      {/* Результат */}
      {showSheet && (
        <View
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "78%", backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}
        >
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
            {busy && (
              <View style={{ alignItems: "center", gap: 4 }}>
                <Loading />
                <Text style={styles.h3}>{t("Reading your card…")}</Text>
                <Text style={[styles.muted, { textAlign: "center" }]}>{t("The first scan after a break can take up to a minute.")}</Text>
              </View>
            )}
            {error && <ErrorBox message={error} />}
            {result && <ScanResult result={result} />}
            {!busy && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                {scansLeft > 0 ? (
                  <>
                    <Button title={t("Scan again")} icon="scan" variant="gold" onPress={reset} style={{ flex: 1 }} />
                    <Button title={t("Photos")} icon="images-outline" variant="secondary" onPress={pickPhoto} style={{ flex: 1 }} />
                  </>
                ) : (
                  // Останній безкоштовний скан: картки зверху ще можна відкрити, а новий скан — уже з тарифом.
                  <Button title={t("Unlock unlimited scans")} icon="diamond" variant="gold" onPress={toPaywall} style={{ flex: 1 }} />
                )}
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const GAMES = tk("Scans Pokémon, One Piece, Magic, Yu-Gi-Oh!, Lorcana and sports cards: one card per photo, with the name and number in focus.");
const TIPS = tk(
  "Tips: lay the card on a plain dark surface and avoid glare on holo cards. If the photo is blurry, hold the phone a bit farther (6–8 in), pinch to zoom in and tap the card to focus.",
);

/** Екран картки бере ціну з каталогу категорії: Pokémon — без параметра, як раніше. */
function candidateParams(c: Candidate): Record<string, string> {
  if (c.category && c.category !== "pokemon") return { id: c.id, category: c.category };
  return c.lang === "ja" ? { id: c.id, lang: "ja" } : { id: c.id };
}

function ScanResult({ result }: { result: ScanResponse }) {
  const r = result.reading;
  const low = r.confidence < 0.6;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.muted}>{t("We read")}</Text>
        <Text style={styles.h2}>{r.name ?? t("Unknown card")}</Text>
        <Meta
          text={[r.category === "other" ? null : categoryLabel(r.category), r.set_name, r.year].filter(Boolean).join(", ")}
          tag={cardNo(r.number)}
          pill={r.is_graded ? `${r.grade_company} ${r.grade}` : null}
        />
        {low && <Text style={[styles.body, { color: colors.warn }]}>{t("Not sure about this one — pick the right card below or retake the photo.")}</Text>}
        {result.mock && <Text style={[styles.body, { color: colors.warn }]}>{t("Demo mode: the server returns a sample card.")}</Text>}
      </View>
      <Text style={styles.h3}>{result.candidates.length ? t("Which card is it?") : t("No matches in the catalog")}</Text>
      {!result.candidates.length && (
        <View style={[styles.card, { gap: 10 }]}>
          <Text style={styles.body}>
            {r.category === "other"
              ? t("This doesn't look like a card we support yet.")
              : t("Check the name and number above. Retake the photo with the bottom edge of the card in focus, or find the card in Sets.")}
          </Text>
          <Button title={t("Browse sets")} icon="albums-outline" variant="secondary" onPress={() => router.replace("/sets")} />
        </View>
      )}
      {result.candidates.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => router.replace({ pathname: "/card/[id]", params: candidateParams(c) })}
          style={({ pressed }) => [styles.card, { flexDirection: "row", gap: 12, alignItems: "center" }, pressed && { opacity: 0.75 }]}
        >
          <CandidateThumb candidate={c} />
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{c.name}</Text>
            <Meta text={[c.lang === "ja" ? t("Japanese card") : null, c.set_name].filter(Boolean).join(", ")} tag={cardNo(c.number)} />
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </Pressable>
      ))}
    </>
  );
}

/** Мініатюра кандидата. Фото спорту бекенд наперед не перевіряє (так скан швидший): не завантажилось —
 * заглушка того ж розміру з номером, як для карток без фото. */
function CandidateThumb({ candidate: c }: { candidate: Candidate }) {
  const [failed, setFailed] = useState(false);
  if (c.image && !failed) {
    return (
      <Image
        source={{ uri: apiImage(c.image) }}
        style={{ width: 52, height: 72, borderRadius: 4 }}
        contentFit={(c.category ?? "pokemon") === "pokemon" ? "cover" : "contain"}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={{ width: 52, height: 72, borderRadius: 4, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", gap: 2 }}>
      <Ionicons name="image-outline" size={18} color={colors.faint} />
      {c.number && <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.faint }}>#{c.number}</Text>}
    </View>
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
