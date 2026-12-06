// Шторка «Додати в колекцію»: скільки копій, який друк, стан або слаб, за скільки куплено, коли і нотатка.
// Усе, крім кнопки «Додати», необов'язкове: найшвидший шлях — відкрити й одразу натиснути «Додати».
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { ApiError, addPortfolioItem, type RawCondition } from "./api";
import { refreshCollection } from "./collection";
import { convert } from "./currency";
import { locale, t, tk, tn } from "./i18n";
import { usePrefs } from "./prefs";
import { SheetModal } from "./Sheet";
import { toast } from "./toast";
import type { Category } from "./types";
import { Button, Chip, Segmented, colors, fonts, money, styles } from "./ui";

export type VariantOption = { value: string; label: string; usd: number | null };

const CONDITIONS: { value: RawCondition; hint: string }[] = [
  { value: "NM", hint: tk("Near Mint: looks fresh from the pack") },
  { value: "LP", hint: tk("Lightly Played: tiny edge or corner wear") },
  { value: "MP", hint: tk("Moderately Played: visible wear, no creases") },
  { value: "HP", hint: tk("Heavily Played: heavy wear or a small crease") },
  { value: "DMG", hint: tk("Damaged: tears, bends or water damage") },
];
const COMPANIES = ["PSA", "BGS", "CGC"];
const GRADES = ["10", "9.5", "9", "8", "7"];
const NOTE_MAX = 280;
const MAX_QTY = 999;

/** YYYY-MM-DD за місцевим часом (toISOString дав би дату за UTC — уночі це «вчора»). */
function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
}
function longDate(v: string): string {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
}

export function AddToCollectionSheet({
  visible,
  onClose,
  cardId,
  category,
  name,
  subtitle,
  image,
  variants,
}: {
  visible: boolean;
  onClose: () => void;
  cardId: string;
  category: Category;
  name: string;
  subtitle: string | null;
  image: string | null;
  /** Друки з ціною в USD (normal, holofoil, reverseHolofoil…). Менше двох — вибору не показуємо. */
  variants: VariantOption[];
}) {
  const prefs = usePrefs();
  const [qty, setQty] = useState(1);
  const [variant, setVariant] = useState<string | null>(null);
  const [slab, setSlab] = useState(false);
  const [condition, setCondition] = useState<RawCondition>("NM");
  const [company, setCompany] = useState("PSA");
  const [grade, setGrade] = useState("10");
  const [paid, setPaid] = useState("");
  const [date, setDate] = useState(ymd(new Date()));
  const [calendar, setCalendar] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Кожне відкриття — з чистого аркуша: друк за замовчуванням — найдешевший (найчастіше це звичайна копія).
  useEffect(() => {
    if (!visible) return;
    setQty(1);
    setVariant(variants.length > 1 ? variants[0].value : null);
    setSlab(false);
    setCondition("NM");
    setPaid("");
    setDate(ymd(new Date()));
    setCalendar(false);
    setNote("");
  }, [visible, variants]);

  // Ціну купівлі вводять у валюті з налаштувань, бекенд зберігає USD. Без курсу — просимо в USD.
  const payCurrency = convert(1, prefs.currency, "USD") === null ? "USD" : prefs.currency;
  const chosenUsd = variants.find((v) => v.value === variant)?.usd ?? variants[0]?.usd ?? null;
  const placeholder = chosenUsd != null && !slab ? money(convert(chosenUsd, "USD", payCurrency) ?? chosenUsd, payCurrency) : payCurrency;
  const paidValue = paid.trim() === "" ? null : Number(paid.replace(",", ".").replace(/[^\d.]/g, ""));
  const paidInvalid = paidValue !== null && !Number.isFinite(paidValue);
  const today = ymd(new Date());
  const yesterday = daysAgo(1);

  async function submit() {
    if (paidInvalid) return toast(t("Check the price: numbers only, like 12.50."));
    setBusy(true);
    try {
      const usd = paidValue === null ? null : (convert(paidValue, payCurrency, "USD") ?? paidValue);
      await addPortfolioItem({
        card_id: cardId,
        category,
        quantity: qty,
        variant,
        condition: slab ? "graded" : "raw",
        grade_company: slab ? company : null,
        grade: slab ? grade : null,
        raw_condition: slab ? null : condition,
        purchase_price: usd === null ? null : Math.round(usd * 100) / 100,
        acquired_on: date,
        note: note.trim() || null,
      });
      await refreshCollection();
      toast(
        slab
          ? t("Fresh Catch! Added as {company} {grade}.", { company, grade })
          : qty > 1
            ? tn(qty, "Fresh Catch! Added {n} copy.", "Fresh Catch! Added {n} copies.")
            : t("Fresh Catch! Added to your collection."),
      );
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Could not add the card."));
    } finally {
      setBusy(false);
    }
  }

  const title = slab ? t("Add {company} {grade}", { company, grade }) : qty > 1 ? tn(qty, "Add {n} copy", "Add {n} copies") : t("Add");

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      header={
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10 }}>
          {/* Заголовок ліворуч, «Скасувати» праворуч: центрування з кнопкою різної ширини (EN/UK) з'їжджало. */}
          <Text style={[styles.h3, { flex: 1 }]} numberOfLines={1}>
            {t("Add to collection")}
          </Text>
          <Button title={t("Cancel")} variant="secondary" small onPress={onClose} />
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 18 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          {image ? (
            <Image source={{ uri: image }} style={{ width: 58, height: 81, borderRadius: 6, backgroundColor: colors.surface }} resizeMode="contain" />
          ) : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.h3} numberOfLines={2}>
              {name}
            </Text>
            {subtitle ? (
              <Text style={styles.muted} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <Stepper value={qty} onChange={setQty} />
        </View>

        {variants.length > 1 && (
          <Field label={t("Print")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {variants.map((v) => (
                <Chip key={v.value} label={v.usd != null ? `${v.label}  ${money(convert(v.usd, "USD", payCurrency) ?? v.usd, payCurrency)}` : v.label} active={variant === v.value} onPress={() => setVariant(v.value)} />
              ))}
            </View>
          </Field>
        )}

        <Field label={t("Condition")}>
          <Segmented
            value={slab ? "slab" : "raw"}
            onChange={(v) => setSlab(v === "slab")}
            options={[
              { value: "raw", label: t("Raw card"), icon: "copy-outline" },
              { value: "slab", label: t("Graded slab"), icon: "ribbon-outline" },
            ]}
          />
          {slab ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {COMPANIES.map((c) => (
                  <Chip key={c} label={c} active={company === c} onPress={() => setCompany(c)} />
                ))}
              </View>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {GRADES.map((g) => (
                  <Chip key={g} label={g} active={grade === g} onPress={() => setGrade(g)} />
                ))}
              </View>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {CONDITIONS.map((c) => (
                  <Chip key={c.value} label={c.value} active={condition === c.value} onPress={() => setCondition(c.value)} />
                ))}
              </View>
              <Text style={[styles.muted, { fontSize: 13 }]}>{t(CONDITIONS.find((c) => c.value === condition)!.hint)}</Text>
            </View>
          )}
        </Field>

        <Field label={t("Paid per card")} hint={t("Optional. We use it to show your profit.")}>
          <TextInput
            value={paid}
            onChangeText={(v) => setPaid(v.slice(0, 12))}
            placeholder={placeholder}
            placeholderTextColor={colors.faint}
            keyboardType="decimal-pad"
            inputMode="decimal"
            accessibilityLabel={t("Paid per card, {currency}", { currency: payCurrency })}
            style={[styles.input, paidInvalid && { borderColor: colors.down }]}
          />
        </Field>

        <Field label={t("When did you get it?")}>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip label={t("Today")} active={date === today && !calendar} onPress={() => (setDate(today), setCalendar(false))} />
            <Chip label={t("Yesterday")} active={date === yesterday && !calendar} onPress={() => (setDate(yesterday), setCalendar(false))} />
            <Chip
              label={date !== today && date !== yesterday ? longDate(date) : t("Pick a date")}
              active={calendar || (date !== today && date !== yesterday)}
              onPress={() => setCalendar((c) => !c)}
            />
          </View>
          {calendar && (
            <MonthCalendar
              value={date}
              max={today}
              onChange={(v) => {
                setDate(v);
                setCalendar(false);
              }}
            />
          )}
        </Field>

        <Field label={t("Note")}>
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={NOTE_MAX}
            multiline
            placeholder={t("Where, from whom, trade details…")}
            placeholderTextColor={colors.faint}
            style={[styles.input, { minHeight: 76, textAlignVertical: "top" }]}
          />
        </Field>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        <Button title={title} icon="add-circle-outline" onPress={submit} loading={busy} />
      </View>
    </SheetModal>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>{label}</Text>
      {children}
      {hint ? <Text style={[styles.muted, { fontSize: 12 }]}>{hint}</Text> : null}
    </View>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const btn = (icon: "remove" | "add", next: number, disabled: boolean, label: string) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, opacity: disabled ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {btn("remove", value - 1, value <= 1, t("Fewer copies"))}
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 20, color: colors.text, minWidth: 28, textAlign: "center" }} accessibilityLiveRegion="polite">
          {value}
        </Text>
        {btn("add", value + 1, value >= MAX_QTY, t("More copies"))}
      </View>
      <Text style={[styles.muted, { fontSize: 11 }]}>{tn(value, "copy", "copies")}</Text>
    </View>
  );
}

/** Місяць сіткою, тиждень з понеділка; дні після max вимкнені. Свій компонент — однаково на вебі й iOS, без нативних залежностей. */
function MonthCalendar({ value, max, onChange }: { value: string; max: string; onChange: (v: string) => void }) {
  const [y0, m0] = value.split("-").map(Number);
  const [month, setMonth] = useState(new Date(y0, m0 - 1, 1));
  const maxMonth = new Date(Number(max.slice(0, 4)), Number(max.slice(5, 7)) - 1, 1);
  const atMax = month >= maxMonth;
  const atMin = month <= new Date(1996, 0, 1);

  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale(), { weekday: "narrow" });
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 1 + i))); // 1.01.2024 — понеділок
  }, []);
  const cells = useMemo(() => {
    const first = (month.getDay() + 6) % 7;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  }, [month]);
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const title = month.toLocaleDateString(locale(), { month: "long", year: "numeric" });

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable onPress={() => shift(-1)} disabled={atMin} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("Previous month")} style={{ padding: 4, opacity: atMin ? 0.3 : 1 }}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text, textTransform: "capitalize" }}>{title}</Text>
        <Pressable onPress={() => shift(1)} disabled={atMax} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("Next month")} style={{ padding: 4, opacity: atMax ? 0.3 : 1 }}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row" }}>
        {weekdays.map((w, i) => (
          <Text key={i} style={{ flex: 1, textAlign: "center", fontSize: 12, color: colors.faint, fontFamily: fonts.semibold }}>
            {w}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {cells.map((d, i) => {
          if (d === null) return <View key={`e${i}`} style={{ width: `${100 / 7}%`, height: 38 }} />;
          const v = ymd(new Date(month.getFullYear(), month.getMonth(), d));
          const selected = v === value;
          const disabled = v > max;
          return (
            <Pressable
              key={v}
              onPress={() => onChange(v)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={longDate(v)}
              style={{ width: `${100 / 7}%`, height: 38, alignItems: "center", justifyContent: "center" }}
            >
              <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: selected ? colors.hero : "transparent" }}>
                <Text style={{ fontSize: 15, fontFamily: selected ? fonts.extrabold : fonts.semibold, color: selected ? "#FFFFFF" : disabled ? colors.faint : colors.text, opacity: disabled ? 0.45 : 1 }}>{d}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
