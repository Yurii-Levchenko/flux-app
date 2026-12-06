// Дизайн-система Mintbinder: кольори з брендингу (branding.pdf, Дарина), шрифт Nunito, спільні компоненти.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { locale, t } from "./i18n";

export type IconName = ComponentProps<typeof Ionicons>["name"];

// Палітра бренду: #1B4284 · #F0DD9B · #F6C868 · #87AEC2 · #6793E6. Решта — нейтральні відтінки під неї.
const light = {
  navy: "#1B4284",
  navyDark: "#122F5F",
  blue: "#6793E6",
  blueSoft: "#E6EEFC",
  steel: "#87AEC2",
  gold: "#F6C868",
  goldDark: "#8A6614", // текст «золотом» на світлому: #C9952B мав 2,5:1, цей — ≥4,5:1 (AA)
  cream: "#F0DD9B",
  creamSoft: "#FBF3DA",
  bg: "#FBF8F1",
  surface: "#FFFFFF",
  surfaceAlt: "#F3EEE2",
  raised: "#FFFFFF", // активний сегмент: світліший за доріжку surfaceAlt
  text: "#14223D",
  muted: "#5E6B80",
  faint: "#6B778B", // було #9AA5B5 (2,4:1) — підписи й плейсхолдери не читались
  border: "#E8E1D2",
  up: "#1F7A52", // AA і як текст на upSoft, і під білим текстом
  upSoft: "#E3F4EC",
  down: "#D0453B",
  danger: "#C0392B",
  dangerSoft: "#FDECEA",
  warn: "#9A6412",
  ghostBg: "#FAF7EF",
  ghostBorder: "#D9D1BE",
  overlay: "rgba(18,47,95,0.35)",
  cardShadow: "#8A7650",
  hero: "#1B4284", // банери й обкладинки: у темній темі лишаються фірмово-сині
};

export type Palette = typeof light;

// Темна тема: глибокий синій фон замість чорного, акценти бренду світліші, щоб читалися на темному.
const dark: Palette = {
  navy: "#7FA2EC",
  navyDark: "#0B1830",
  blue: "#8DB0F2",
  blueSoft: "#1D2E50",
  steel: "#87AEC2",
  gold: "#F6C868",
  goldDark: "#F2C25A",
  cream: "#F0DD9B",
  creamSoft: "#3A311B",
  bg: "#0C1424",
  surface: "#151F35",
  surfaceAlt: "#1E2A45",
  raised: "#30416A",
  text: "#EDF1F9",
  muted: "#A4AFC3",
  faint: "#7A87A0", // було #6C7891 (4,1:1 на тлі)
  border: "#27344F",
  up: "#46C58E",
  upSoft: "#14382A",
  down: "#F07167",
  danger: "#F07167",
  dangerSoft: "#3B1E22",
  warn: "#E6A548",
  ghostBg: "#111B2E",
  ghostBorder: "#33425F",
  overlay: "rgba(0,0,0,0.6)",
  cardShadow: "#000000",
  hero: "#1B4284",
};

export type ThemeName = "light" | "dark";

// Живі прив'язки ES-модулів: після applyTheme() кожен `import { colors, styles }` бачить нові значення.
// Корінь застосунку перемонтовує дерево з key={тема}, тож усі екрани перемальовуються.
export let colors: Palette = light;
export let isDark = false;

export function applyTheme(name: ThemeName): void {
  if ((name === "dark") === isDark) return;
  isDark = name === "dark";
  colors = isDark ? dark : light;
  styles = makeStyles(colors);
}

export const fonts = {
  regular: "Nunito_400Regular",
  semibold: "Nunito_600SemiBold",
  bold: "Nunito_700Bold",
  extrabold: "Nunito_800ExtraBold",
  black: "Nunito_900Black",
};

export function money(value: number | null | undefined, currency = "USD"): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat(locale(), { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 2 }).format(value);
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" });
}

// ---------- Текст ----------
export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.h1, style]}>{children}</Text>;
}

// ---------- Кнопки ----------
type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "gold" | "secondary" | "ghost" | "danger";
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
};

const buttonColors = (c: Palette) => ({
  primary: { bg: isDark ? "#3B6BD0" : c.navy, border: isDark ? "#3B6BD0" : c.navy, fg: "#FFFFFF" },
  gold: { bg: c.gold, border: c.gold, fg: "#122F5F" },
  secondary: { bg: c.surface, border: c.border, fg: c.navy },
  ghost: { bg: "transparent", border: "transparent", fg: c.navy },
  danger: { bg: c.surface, border: isDark ? "#5A2A2E" : "#F1C9C4", fg: c.danger },
});

export function Button({ title, onPress, variant = "primary", icon, disabled, loading, style, small }: ButtonProps) {
  const v = buttonColors(colors)[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && { paddingVertical: 10, paddingHorizontal: 14 },
        { backgroundColor: v.bg, borderColor: v.border },
        variant === "primary" && styles.shadow,
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {icon && <Ionicons name={icon} size={small ? 16 : 18} color={v.fg} />}
          <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: v.fg, textAlign: "center", flexShrink: 1 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  dark,
  label,
  badge,
}: {
  icon: IconName;
  onPress: () => void;
  dark?: boolean;
  label: string;
  badge?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconButton,
        dark && { backgroundColor: colors.hero, borderColor: colors.hero },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Ionicons name={icon} size={20} color={dark ? colors.gold : colors.navy} />
      {badge && <View style={styles.badge} />}
    </Pressable>
  );
}

// ---------- Заголовки екранів ----------
/** Великий заголовок для вкладок (Home, Collection, Sets, Search). */
/** Кнопка в правій частині системної шапки екрана: на iOS відступ дає сама шапка, у вебі й Android — додаємо. */
export function HeaderAction({ children }: { children: ReactNode }) {
  return <View style={{ marginRight: Platform.OS === "ios" ? 0 : 12 }}>{children}</View>;
}

export function LargeHeader({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.largeHeader, { paddingTop: insets.top + 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 }}>
        {left}
        <Text style={styles.h1} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>{right}</View>
    </View>
  );
}

// ---------- Контейнери ----------
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Заголовок секції (h2) з необов'язковим підзаголовком і посиланням «See all ›» праворуч — один стиль на всі екрани. */
export function SectionHeader({ title, subtitle, onSeeAll }: { title: string; subtitle?: string; onSeeAll?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginTop: 8 }}>
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.h2}>{title}</Text>
        {subtitle ? <Text style={[styles.h2, { color: colors.faint }]}>{subtitle}</Text> : null}
      </View>
      {onSeeAll && (
        <Pressable
          onPress={onSeeAll}
          hitSlop={10}
          accessibilityRole="link"
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 2, paddingBottom: 3 }, pressed && { opacity: 0.6 }]}
        >
          <Text style={{ color: colors.navy, fontFamily: fonts.bold, fontSize: 15 }}>{t("See all")}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.navy} />
        </Pressable>
      )}
    </View>
  );
}

export function SectionLabel({ children, count }: { children: string; count?: number }) {
  if (count === undefined) return <Text style={styles.sectionLabel}>{children.toUpperCase()}</Text>;
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${children}, ${count}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: styles.sectionLabel.marginTop }}
    >
      <Text style={[styles.sectionLabel, { marginTop: 0 }]}>{children.toUpperCase()}</Text>
      <CountBadge n={count} />
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.error}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Ionicons name="alert-circle" size={18} color={colors.danger} />
        <Text style={[styles.body, { color: colors.danger, flex: 1 }]}>{message}</Text>
      </View>
      {onRetry && <Button title={t("Try again")} variant="secondary" small onPress={onRetry} style={{ marginTop: 10 }} />}
    </View>
  );
}

const LOADER_W = 78;
const LOADER_H = 109; // пропорції колекційної картки 63 × 88 мм
const SLOW_HINT_MS = 8000;

/** Завантаження: фірмова картка (navy, золота рамка), яка легенько гойдається, по ній пробігає відблиск.
 *  Якщо довго (безкоштовний Render прокидається до хвилини) — підказка, що сервер прокидається. */
export function Loading({ label }: { label?: string }) {
  const t0 = useRef(new Animated.Value(0)).current;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t0, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" }),
    );
    loop.start();
    const timer = setTimeout(() => setSlow(true), SLOW_HINT_MS);
    return () => {
      loop.stop();
      clearTimeout(timer);
    };
  }, [t0]);
  const shine = t0.interpolate({ inputRange: [0, 1], outputRange: [-LOADER_W * 1.4, LOADER_W * 1.4] });
  const bob = t0.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -5, 0] });
  const tilt = t0.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-5deg", "3deg", "-5deg"] });
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label ?? t("Loading…")} style={{ padding: 36, alignItems: "center", gap: 14 }}>
      <Animated.View
        style={{
          width: LOADER_W,
          height: LOADER_H,
          borderRadius: 9,
          borderWidth: 3,
          borderColor: colors.gold,
          backgroundColor: colors.hero,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          transform: [{ translateY: bob }, { rotate: tilt }],
          shadowColor: colors.cardShadow,
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 6 },
          elevation: 4,
        }}
      >
        <View style={{ position: "absolute", top: 6, left: 6, right: 6, bottom: 6, borderRadius: 5, borderWidth: 1, borderColor: "rgba(246,200,104,0.45)" }} />
        <Ionicons name="sparkles" size={26} color={colors.gold} />
        <Animated.View
          style={{
            position: "absolute",
            top: -30,
            bottom: -30,
            width: 26,
            backgroundColor: "rgba(255,255,255,0.28)",
            transform: [{ translateX: shine }, { rotate: "20deg" }],
          }}
        />
      </Animated.View>
      {label && <Text style={styles.muted}>{label}</Text>}
      {slow && <Text style={[styles.muted, { fontSize: 12, textAlign: "center", maxWidth: 280 }]}>{t("The server is waking up — this can take up to a minute.")}</Text>}
    </View>
  );
}

// ---------- Перемикачі ----------
/** Сегментований перемикач у вигляді «таблеток» (Cards / Sealed / Slabs…). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string; icon?: IconName; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segmented, style]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            {o.icon && <Ionicons name={o.icon} size={15} color={active ? colors.navy : colors.muted} />}
            <Text style={[styles.segmentText, active && { color: colors.navy, fontFamily: fonts.extrabold }]} numberOfLines={1}>
              {o.label}
              {o.count !== undefined ? <Text style={{ color: colors.faint }}> {o.count}</Text> : null}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Чип фільтра. count — кількість у власному бейджі праворуч, а не «Назва · 3» в одному рядку. */
export function Chip({
  label,
  active,
  onPress,
  count,
  removable,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  count?: number;
  /** Активний фільтр: іконка хрестика замість гліфа «✕» у тексті. */
  removable?: boolean;
}) {
  const a11y = removable ? t("Remove filter {label}", { label }) : count === undefined ? undefined : `${label}, ${count}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={a11y}
      style={[styles.chip, (count !== undefined || removable) && styles.chipWithCount, active && { backgroundColor: colors.hero, borderColor: colors.hero }]}
    >
      <Text style={[styles.chipText, active && { color: "#FFFFFF" }]}>{label}</Text>
      {count !== undefined && <CountBadge n={count} tint={active ? "#FFFFFF" : undefined} />}
      {removable && <Ionicons name="close" size={14} color={active ? "#FFFFFF" : colors.muted} />}
    </Pressable>
  );
}

/** Число в маленькій пігулці: лічильник у чипі чи над групою рядків. */
export function CountBadge({ n, tint }: { n: number; /** Колір тексту чипа (#RRGGBB) на кольоровій заливці: бейдж бере його ж напівпрозорим. */ tint?: string }) {
  const tinted = tint && /^#[0-9a-f]{6}$/i.test(tint);
  return (
    <View style={[styles.countBadge, tinted && { backgroundColor: `${tint}2E` }]}>
      <Text style={[styles.countText, tinted && { color: tint }]}>{n}</Text>
    </View>
  );
}

/** Мета-рядок під назвою: сет звичайним текстом, номер — окремим тегом. Без роздільників-крапок. */
export function Meta({
  text,
  tag,
  pill,
  center,
  onTextPress,
}: {
  text?: string | null;
  tag?: string | null;
  pill?: string | null;
  center?: boolean;
  /** Текст — посилання (напр. назва сету веде на сторінку сету). */
  onTextPress?: () => void;
}) {
  if (!text && !tag && !pill) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: center ? "center" : "flex-start" }}>
      {text && onTextPress ? (
        <Text accessibilityRole="link" onPress={onTextPress} style={[styles.muted, { color: colors.navy, fontFamily: fonts.bold }]}>
          {text}
        </Text>
      ) : text ? (
        <Text style={styles.muted}>{text}</Text>
      ) : null}
      {tag ? (
        <View style={styles.metaTag}>
          <Text style={styles.metaTagText}>{tag}</Text>
        </View>
      ) : null}
      {pill ? <Pill label={pill} /> : null}
    </View>
  );
}

// ---------- Поля ----------
export function SearchField({
  value,
  onChangeText,
  placeholder,
  onSubmit,
  right,
  autoFocus,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  onSubmit?: () => void;
  right?: ReactNode;
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    // Рамку фокусу браузера прибрано (noOutline) — показуємо свою, щоб з клавіатури було видно, де курсор.
    <View style={[styles.searchField, focused && { borderColor: colors.navy }]}>
      <Ionicons name="search" size={18} color={colors.faint} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        style={styles.searchInput}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText("")} hitSlop={8} accessibilityLabel={t("Clear search")}>
          <Ionicons name="close-circle" size={18} color={colors.faint} />
        </Pressable>
      )}
      {right}
    </View>
  );
}

/** Підтвердження небезпечної дії: Alert на телефоні, window.confirm у вебі. */
export function confirmAction(title: string, text: string, action: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(window.confirm(`${title}\n\n${text}`));
  return new Promise((resolve) =>
    Alert.alert(title, text, [
      { text: t("Cancel"), style: "cancel", onPress: () => resolve(false) },
      { text: action, style: "destructive", onPress: () => resolve(true) },
    ]),
  );
}

// ---------- Рядки налаштувань ----------
export function ListGroup({ children }: { children: ReactNode }) {
  return <View style={styles.listGroup}>{children}</View>;
}

export function ListRow({
  icon,
  tint,
  label,
  value,
  onPress,
  toggle,
  onToggle,
  last,
  external,
}: {
  icon: IconName;
  tint: string;
  label: string;
  value?: string;
  onPress?: () => void;
  toggle?: boolean;
  onToggle?: (v: boolean) => void;
  last?: boolean;
  external?: boolean;
}) {
  const content = (
    <View style={[styles.listRow, !last && styles.listRowBorder]}>
      <View style={[styles.listIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="#FFFFFF" />
      </View>
      <Text style={[styles.body, { flex: 1, fontFamily: fonts.bold }]}>{label}</Text>
      {value !== undefined && <Text style={styles.muted}>{value}</Text>}
      {toggle !== undefined ? (
        <Switch
          value={toggle}
          onValueChange={onToggle}
          trackColor={{ true: isDark ? "#3B6BD0" : colors.navy, false: colors.border }}
          thumbColor="#FFFFFF"
          {...({ activeThumbColor: "#FFFFFF" } as object)}
        />
      ) : (
        onPress && <Ionicons name={external ? "arrow-up-outline" : "chevron-forward"} size={16} color={colors.faint} style={external ? { transform: [{ rotate: "45deg" }] } : undefined} />
      )}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole={external ? "link" : "button"} style={({ pressed }) => pressed && { backgroundColor: colors.surfaceAlt }}>
      {content}
    </Pressable>
  );
}

// ---------- Порожні стани ----------
type Art = "cards" | "sealed" | "slab" | "binder" | "set" | "search" | "bell";

/** Ілюстрація з пунктирних «карток» — як заготовка, яку заповнить колекція. */
export function EmptyArt({ kind }: { kind: Art }) {
  if (kind === "binder") {
    return (
      <View style={[styles.binder]}>
        {[0, 1].map((side) => (
          <View key={side} style={styles.binderPage}>
            {Array.from({ length: 9 }).map((_, i) => (
              <View key={i} style={styles.binderPocket} />
            ))}
          </View>
        ))}
        <View style={styles.binderRings}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.binderRing} />
          ))}
        </View>
      </View>
    );
  }
  const icon: Record<Art, IconName> = {
    cards: "add",
    sealed: "cube-outline",
    slab: "ribbon-outline",
    binder: "add",
    set: "albums-outline",
    search: "search",
    bell: "notifications-outline",
  };
  return (
    <View style={{ width: 200, height: 210, alignItems: "center", justifyContent: "center" }}>
      <View style={[styles.ghostCard, { transform: [{ rotate: "-9deg" }, { translateX: -34 }], opacity: 0.7 }]} />
      <View style={[styles.ghostCard, { position: "absolute", transform: [{ rotate: "5deg" }, { translateX: 22 }] }]}>
        <Ionicons name={icon[kind]} size={34} color={colors.steel} />
      </View>
      <Ionicons name="sparkles" size={18} color={colors.gold} style={{ position: "absolute", top: 6, right: 26 }} />
    </View>
  );
}

export function EmptyState({
  art,
  title,
  text,
  children,
}: {
  art: Art;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.emptyBox}>
      <EmptyArt kind={art} />
      <Text style={[styles.h2, { textAlign: "center", marginTop: 8 }]}>{title}</Text>
      {text && <Text style={[styles.muted, { textAlign: "center", maxWidth: 300 }]}>{text}</Text>}
      {children && <View style={{ alignSelf: "stretch", gap: 10, marginTop: 14 }}>{children}</View>}
    </View>
  );
}

export function Pill({ label, tone = "navy" }: { label: string; tone?: "navy" | "gold" | "up" | "down" | "muted" }) {
  const map = {
    navy: [colors.blueSoft, colors.navy],
    gold: [colors.creamSoft, colors.goldDark],
    up: [colors.upSoft, colors.up],
    down: [colors.dangerSoft, colors.down],
    muted: [colors.surfaceAlt, colors.muted],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text style={{ color: fg, fontFamily: fonts.extrabold, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

// У вебі браузер малює жовту рамку фокусу навколо поля всередині нашої рамки — прибираємо її.
const noOutline = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as object;

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, maxWidth: 640, width: "100%", alignSelf: "center", paddingBottom: 120 },
  shadow: { shadowColor: colors.navyDark, shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    gap: 6,
    shadowColor: colors.cardShadow,
    shadowOpacity: isDark ? 0.3 : 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  h1: { fontSize: 30, fontFamily: fonts.black, color: colors.text, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontFamily: fonts.extrabold, color: colors.text },
  h3: { fontSize: 16, fontFamily: fonts.extrabold, color: colors.text },
  body: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  muted: { fontSize: 13, fontFamily: fonts.semibold, color: colors.muted },
  big: { fontSize: 32, fontFamily: fonts.black, color: colors.text, letterSpacing: -0.5 },
  sectionLabel: { fontSize: 11, fontFamily: fonts.extrabold, color: colors.faint, letterSpacing: 1.4, marginTop: 10, marginLeft: 4 },
  button: { borderRadius: 999, paddingVertical: 15, paddingHorizontal: 18, alignItems: "center", borderWidth: 1 },
  buttonText: { fontSize: 16, fontFamily: fonts.extrabold, textAlign: "center" }, // довгі переклади переносяться — по центру
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: { position: "absolute", top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold },
  largeHeader: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  error: { backgroundColor: colors.dangerSoft, borderRadius: 16, padding: 12 },
  segmented: { flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: 999, padding: 4, gap: 2 },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 999,
  },
  segmentActive: { backgroundColor: colors.raised, shadowColor: colors.cardShadow, shadowOpacity: 0.12, shadowRadius: 6, elevation: 1 },
  segmentText: { fontSize: 13, fontFamily: fonts.bold, color: colors.muted },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipText: { fontSize: 13, fontFamily: fonts.bold, color: colors.text },
  chipWithCount: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 8 },
  countBadge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: 11, fontFamily: fonts.extrabold, color: colors.muted, fontVariant: ["tabular-nums"] },
  metaTag: { borderRadius: 6, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 6, paddingVertical: 1 },
  metaTagText: { fontSize: 12, fontFamily: fonts.bold, color: colors.muted, fontVariant: ["tabular-nums"], letterSpacing: 0.3 },
  searchField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    height: 48,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, fontFamily: fonts.semibold, color: colors.text, height: "100%", ...noOutline },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: fonts.semibold,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  listGroup: { backgroundColor: colors.surface, borderRadius: 20, overflow: "hidden" },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13, minHeight: 52 },
  listRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  listIcon: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  emptyBox: { backgroundColor: colors.surface, borderRadius: 24, padding: 20, alignItems: "center", gap: 6 },
  ghostCard: {
    width: 118,
    height: 164,
    borderRadius: 14,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.ghostBorder,
    backgroundColor: colors.ghostBg,
    alignItems: "center",
    justifyContent: "center",
  },
  binder: {
    width: 230,
    height: 160,
    borderRadius: 14,
    backgroundColor: colors.hero,
    padding: 8,
    flexDirection: "row",
    gap: 10,
    marginVertical: 18,
  },
  binderPage: { flex: 1, backgroundColor: colors.ghostBg, borderRadius: 6, flexDirection: "row", flexWrap: "wrap", padding: 4, gap: 4 },
  binderPocket: { width: "29%", height: "29%", borderRadius: 3, borderWidth: 1, borderStyle: "dashed", borderColor: colors.ghostBorder, flexGrow: 1 },
  binderRings: { position: "absolute", left: "50%", top: 24, bottom: 24, marginLeft: -9, justifyContent: "space-between" },
  binderRing: { width: 18, height: 10, borderRadius: 5, backgroundColor: colors.steel },
});

export let styles = makeStyles(colors);
