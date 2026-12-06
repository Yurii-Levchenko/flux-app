// Спільна форма для входу і реєстрації (email + пароль через Supabase Auth).
// Оформлена як онбординг: лого, заголовок, що дає акаунт. Якщо на вхід привела дія (створити подію,
// записатися, додати друга) — зверху банер із поясненням, а після входу повертаємо людину до цієї дії.
import { Ionicons } from "@expo/vector-icons";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { reloadAccountData } from "./accountData";
import { claimDevice } from "./api";
import { AUTH_REASONS, authReason, type AuthReason } from "./authGate";
import { LogoBadge } from "./brand";
import { t, tk } from "./i18n";
import { supabase } from "./supabase";
import { Button, ErrorBox, colors, fonts, styles, type IconName } from "./ui";

const MIN_PASSWORD = 8;

const PERKS: { icon: IconName; text: string }[] = [
  { icon: "cloud-done", text: tk("Your collection is backed up and opens on any device") },
  { icon: "calendar", text: tk("Join events and go with friends") },
  { icon: "bookmark", text: tk("Wishlist, tags and saved sets stay in sync") },
];

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const reason = authReason(useLocalSearchParams<{ reason?: string }>().reason);
  const params = reason ? { reason } : {};
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Помилки полів — під самим полем, щоб форма не стрибала і було видно, що виправити.
  const [fieldError, setFieldError] = useState<{ email?: string; password?: string }>({});
  const [showPassword, setShowPassword] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit() {
    const address = email.trim().toLowerCase();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(address)) return setFieldError({ email: t("Enter a valid email.") });
    if (password.length < (signup ? MIN_PASSWORD : 1)) {
      return setFieldError({ password: signup ? t("Password must be at least {n} characters.", { n: MIN_PASSWORD }) : t("Enter your password.") });
    }
    setFieldError({});
    setBusy(true);
    try {
      const { data, error: authError } = signup
        ? await supabase.auth.signUp({ email: address, password })
        : await supabase.auth.signInWithPassword({ email: address, password });
      if (authError) return setError(friendly(authError.message));
      // Supabase не каже прямо, що email уже зайнятий (захист від перебору): повертає користувача без identities.
      if (signup && data.user && data.user.identities?.length === 0) return setError(t("This email already has an account. Log in instead."));
      if (!data.session) return setCheckEmail(true); // увімкнено підтвердження email
      // Картки, зібрані без реєстрації, переносимо в акаунт. Не вийшло — не блокуємо вхід.
      await claimDevice().catch(() => undefined);
      await reloadAccountData();
      finish(reason);
    } catch {
      setError(t("No connection to the server. Check your internet and try again."));
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={{ alignItems: "center", gap: 10, paddingTop: 16 }}>
          <Badge icon="mail-unread" />
          <Text style={[styles.h1, { textAlign: "center", fontSize: 26 }]}>{t("Check your email")}</Text>
          <Text style={[styles.body, { textAlign: "center", color: colors.muted, lineHeight: 22 }]}>
            {t("We sent a confirmation link to {email}. Open it, then come back and log in.", { email: email.trim() })}
          </Text>
        </View>
        <Button title={t("Go to log in")} onPress={() => router.replace({ pathname: "/login", params })} />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: 20 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets // iOS: клавіатура не перекриває пароль і кнопку
    >
      <View style={{ alignItems: "center", gap: 8 }}>
        <LogoBadge size={88} />
        <Text style={{ fontFamily: fonts.extrabold, color: colors.goldDark, fontSize: 13, letterSpacing: 1.2, marginTop: 6 }}>
          {(signup ? t("Join Mintbinder") : t("Welcome back")).toUpperCase()}
        </Text>
        <Text style={[styles.h1, { textAlign: "center", fontSize: 26 }]}>{signup ? t("Create your free account") : t("Log in to Mintbinder")}</Text>
        {/* Якщо є банер із причиною — він і є підзаголовком, щоб не повторювати «Увійди…» двічі. */}
        {!(reason && !signup) && (
          <Text style={[styles.body, { textAlign: "center", color: colors.muted, lineHeight: 22 }]}>
            {signup ? t("It takes a minute. Cards you already added on this device move to your account.") : t("Log in to see your collection on this device.")}
          </Text>
        )}
      </View>

      {reason && <ReasonBanner reason={reason} />}
      {signup && <Perks />}

      <View style={styles.card}>
        <Text style={styles.muted}>{t("Email")}</Text>
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.faint}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (fieldError.email) setFieldError({});
          }}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        {fieldError.email && <FieldError text={fieldError.email} />}
        <Text style={[styles.muted, { marginTop: 6 }]}>{t("Password")}</Text>
        <View style={{ justifyContent: "center" }}>
          <TextInput
            style={[styles.input, { paddingRight: 48 }]}
            placeholderTextColor={colors.faint}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (fieldError.password) setFieldError({});
            }}
            placeholder={signup ? t("At least {n} characters", { n: MIN_PASSWORD }) : t("Your password")}
            secureTextEntry={!showPassword}
            autoComplete={signup ? "new-password" : "current-password"}
            textContentType={signup ? "newPassword" : "password"}
            onSubmitEditing={submit}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? t("Hide password") : t("Show password")}
            onPress={() => setShowPassword((v) => !v)}
            hitSlop={8}
            style={{ position: "absolute", right: 12, padding: 4 }}
          >
            <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.muted} />
          </Pressable>
        </View>
        {fieldError.password && <FieldError text={fieldError.password} />}
      </View>
      {error && <ErrorBox message={error} />}
      <Button title={signup ? t("Create account") : t("Log in")} variant={signup ? "gold" : "primary"} onPress={submit} loading={busy} />
      {signup && (
        <Text style={[styles.muted, { textAlign: "center", fontSize: 12, lineHeight: 18 }]}>
          {t("By creating an account, you accept the")}{" "}
          <Text accessibilityRole="link" style={{ color: colors.navy, fontFamily: fonts.bold }} onPress={() => router.push("/terms")}>
            {t("Terms of Use")}
          </Text>
          {` ${t("and")} `}
          <Text accessibilityRole="link" style={{ color: colors.navy, fontFamily: fonts.bold }} onPress={() => router.push("/privacy")}>
            {t("Privacy Policy")}
          </Text>
        </Text>
      )}

      {signup ? (
        <Link href={{ pathname: "/login", params }} replace style={{ color: colors.navy, textAlign: "center", padding: 8, fontFamily: fonts.bold }}>
          {t("Already have an account? Log in")}
        </Link>
      ) : (
        <JoinCard onJoin={() => router.replace({ pathname: "/signup", params })} />
      )}
    </ScrollView>
  );
}

/** Куди повернути людину після входу: до дії, заради якої входила, інакше — у профіль. */
function finish(reason: AuthReason | null) {
  const next = reason ? AUTH_REASONS[reason].next : undefined;
  if (next) router.replace(next);
  else if (reason && router.canGoBack()) router.back();
  else router.replace("/profile");
}

function FieldError({ text }: { text: string }) {
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
      <Ionicons name="alert-circle" size={15} color={colors.danger} />
      <Text style={[styles.muted, { color: colors.danger, flex: 1 }]}>{text}</Text>
    </View>
  );
}

function Badge({ icon }: { icon: IconName }) {
  return (
    <View style={{ width: 88, height: 88, borderRadius: 26, backgroundColor: colors.hero, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={icon} size={40} color={colors.gold} />
    </View>
  );
}

/** Чому треба увійти: «Увійди, щоб створити подію» тощо. */
function ReasonBanner({ reason }: { reason: AuthReason }) {
  const info = AUTH_REASONS[reason];
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: 14, borderRadius: 16, backgroundColor: colors.creamSoft, borderWidth: 1, borderColor: colors.gold }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={info.icon} size={20} color="#122F5F" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.h3, { fontSize: 15 }]}>{t(info.title)}</Text>
        <Text style={[styles.body, { color: colors.muted, fontSize: 13, lineHeight: 18 }]}>{t(info.text)}</Text>
      </View>
    </View>
  );
}

/** Що дає акаунт — список у стилі третього слайду онбордингу. */
function Perks({ dark = false }: { dark?: boolean }) {
  return (
    <View style={{ gap: 10 }}>
      {PERKS.map((p) => (
        <View key={p.text} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              backgroundColor: dark ? "rgba(255,255,255,0.12)" : colors.blueSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name={p.icon} size={18} color={dark ? colors.gold : colors.navy} />
          </View>
          <Text style={[styles.body, { flex: 1, lineHeight: 20 }, dark && { color: "#FFFFFF" }]}>{t(p.text)}</Text>
        </View>
      ))}
    </View>
  );
}

/** На екрані входу: синя картка-запрошення створити акаунт для тих, у кого його ще немає. */
function JoinCard({ onJoin }: { onJoin: () => void }) {
  return (
    <View style={{ backgroundColor: colors.hero, borderRadius: 20, padding: 18, gap: 14, marginTop: 8 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: fonts.extrabold, color: colors.gold, fontSize: 12, letterSpacing: 1.2 }}>{t("New here?").toUpperCase()}</Text>
        <Text style={{ fontFamily: fonts.black, color: "#FFFFFF", fontSize: 20 }}>{t("Create a free account")}</Text>
      </View>
      <Perks dark />
      <Button title={t("Create account")} icon="person-add" variant="gold" onPress={onJoin} />
    </View>
  );
}

/** Повідомлення Supabase — англійською й технічні; робимо їх зрозумілими. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return t("Wrong email or password.");
  if (m.includes("already registered")) return t("This email already has an account. Log in instead.");
  if (m.includes("not confirmed")) return t("Confirm your email first — check your inbox.");
  if (m.includes("rate limit")) return t("Too many attempts. Please wait a minute and try again.");
  if (m.includes("sending confirmation") || m.includes("not authorized")) return t("We couldn't send the confirmation email. Try again later.");
  return message;
}
