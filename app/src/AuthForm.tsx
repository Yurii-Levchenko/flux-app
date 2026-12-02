// Спільна форма для входу і реєстрації (email + пароль через Supabase Auth).
import { Link, router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { claimDevice } from "./api";
import { t } from "./i18n";
import { supabase } from "./supabase";
import { Button, ErrorBox, colors, fonts, styles } from "./ui";

const MIN_PASSWORD = 8;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit() {
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError(t("Enter a valid email."));
    if (password.length < (signup ? MIN_PASSWORD : 1)) {
      return setError(signup ? t("Password must be at least {n} characters.", { n: MIN_PASSWORD }) : t("Enter your password."));
    }
    setError(null);
    setBusy(true);
    try {
      const { data, error: authError } = signup
        ? await supabase.auth.signUp({ email: address, password })
        : await supabase.auth.signInWithPassword({ email: address, password });
      if (authError) return setError(friendly(authError.message));
      if (!data.session) return setCheckEmail(true); // увімкнено підтвердження email
      // Картки, зібрані без реєстрації, переносимо в акаунт. Не вийшло — не блокуємо вхід.
      await claimDevice().catch(() => undefined);
      router.replace("/profile");
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.h2}>{t("Check your email")}</Text>
          <Text style={styles.body}>
            {t("We sent a confirmation link to {email}. Open it, then come back and log in.", { email: email.trim() })}
          </Text>
        </View>
        <Button title={t("Go to log in")} onPress={() => router.replace("/login")} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.h1}>{signup ? t("Create your account") : t("Welcome back")}</Text>
      <Text style={styles.muted}>
        {signup
          ? t("Keep your collection safe and use it on any device. Cards you already added move to your account.")
          : t("Log in to see your collection on this device.")}
      </Text>
      {error && <ErrorBox message={error} />}
      <View style={styles.card}>
        <Text style={styles.muted}>{t("Email")}</Text>
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.faint}
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <Text style={[styles.muted, { marginTop: 6 }]}>{t("Password")}</Text>
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.faint}
          value={password}
          onChangeText={setPassword}
          placeholder={signup ? t("At least {n} characters", { n: MIN_PASSWORD }) : t("Your password")}
          secureTextEntry
          autoComplete={signup ? "new-password" : "current-password"}
          textContentType={signup ? "newPassword" : "password"}
          onSubmitEditing={submit}
        />
      </View>
      <Button title={signup ? t("Create account") : t("Log in")} onPress={submit} loading={busy} />
      <Link href={signup ? "/login" : "/signup"} replace style={{ color: colors.navy, textAlign: "center", padding: 8, fontFamily: fonts.bold }}>
        {signup ? t("Already have an account? Log in") : t("New here? Create an account")}
      </Link>
    </ScrollView>
  );
}

/** Повідомлення Supabase — англійською й технічні; робимо їх зрозумілими. */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return t("Wrong email or password.");
  if (m.includes("already registered")) return t("This email already has an account. Log in instead.");
  if (m.includes("not confirmed")) return t("Confirm your email first — check your inbox.");
  if (m.includes("rate limit")) return t("Too many attempts. Please wait a minute and try again.");
  return message;
}
