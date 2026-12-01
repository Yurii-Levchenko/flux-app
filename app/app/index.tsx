// Екран 1: фото картки → скан → вибір правильної картки з кандидатів.
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { Link, router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ApiError, scanCard, warmUp } from "../src/api";
import type { ScanResponse } from "../src/types";
import { Button, ErrorBox, colors, styles } from "../src/ui";

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 0.7, // менший файл — швидше завантаження і дешевший скан
};

export default function ScanScreen() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(warmUp, []);

  async function pick(source: "camera" | "library") {
    setError(null);
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError("Camera access is needed to scan a card. You can also choose a photo instead.");
        return;
      }
    }
    const res =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
        : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setPhoto(asset.uri);
    setResult(null);
    setBusy(true);
    try {
      setResult(await scanCard(asset));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not scan the card. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const reading = result?.reading;
  const lowConfidence = reading ? reading.confidence < 0.6 : false;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={{ gap: 4 }}>
        <Text style={styles.h1}>Know the value.</Text>
        <Text style={styles.muted}>Snap a card — get its price with the source and a grading tip in seconds.</Text>
      </View>

      <Button title="Take a photo" onPress={() => pick("camera")} loading={busy} />
      <Button title="Choose from photos" variant="secondary" onPress={() => pick("library")} disabled={busy} />

      {photo && (
        <Image source={{ uri: photo }} style={{ width: "100%", height: 260, borderRadius: 14 }} contentFit="contain" />
      )}
      {busy && <Text style={styles.muted}>Reading your card… The first scan can take up to a minute.</Text>}
      {error && <ErrorBox message={error} />}

      {reading && (
        <View style={styles.card}>
          <Text style={styles.muted}>We read</Text>
          <Text style={styles.h2}>
            {reading.name ?? "Unknown card"}
            {reading.number ? ` · ${reading.number}` : ""}
          </Text>
          <Text style={styles.muted}>
            {[reading.set_name, reading.year, reading.is_graded ? `${reading.grade_company} ${reading.grade}` : null]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {lowConfidence && (
            <Text style={{ color: colors.warn }}>Not sure about this one — pick the right card below or retake the photo.</Text>
          )}
          {result?.mock && <Text style={{ color: colors.warn }}>Demo mode: the server returns a sample card.</Text>}
        </View>
      )}

      {result && (
        <View style={{ gap: 8 }}>
          <Text style={styles.h2}>{result.candidates.length ? "Which card is it?" : "No matches in the catalog"}</Text>
          {result.candidates.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => router.push({ pathname: "/card/[id]", params: { id: c.id } })}
              style={({ pressed }) => [styles.card, { flexDirection: "row", gap: 12, alignItems: "center" }, pressed && { opacity: 0.7 }]}
            >
              {c.image && <Image source={{ uri: c.image }} style={{ width: 56, height: 78, borderRadius: 4 }} contentFit="cover" />}
              <View style={{ flex: 1 }}>
                <Text style={styles.body}>{c.name}</Text>
                <Text style={styles.muted}>
                  {[c.set_name, c.number && `#${c.number}`].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={{ color: colors.mint, fontSize: 22 }}>›</Text>
            </Pressable>
          ))}
        </View>
      )}

      <Link href="/portfolio" asChild>
        <Pressable style={{ paddingVertical: 12, alignItems: "center" }}>
          <Text style={{ color: colors.mintDark, fontWeight: "600" }}>My collection →</Text>
        </Pressable>
      </Link>
    </ScrollView>
  );
}
