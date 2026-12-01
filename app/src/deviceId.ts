// Вхід без реєстрації: UUID пристрою генеруємо один раз і зберігаємо.
// AsyncStorage працює і на телефоні, і у вебі (там — localStorage).
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";

const KEY = "mintbinder.device_id";
let cached: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  let id: string | null = null;
  try {
    id = await AsyncStorage.getItem(KEY);
  } catch {
    // Сховище недоступне (напр. приватний режим браузера) — працюємо з ID лише на цю сесію.
  }
  if (!id) {
    id = Crypto.randomUUID();
    try {
      await AsyncStorage.setItem(KEY, id);
    } catch {
      // див. вище
    }
  }
  cached = id;
  return id;
}
