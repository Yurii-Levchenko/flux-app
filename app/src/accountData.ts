// Дані, що належать користувачу (колекція, вішліст, збережені сети), живуть у модульних сторах і
// завантажуються один раз. Коли змінюється, хто увійшов, їх треба перечитати — інакше після входу
// видно вішліст пристрою, а після виходу — вішліст акаунта.
import { refreshCollection } from "./collection";
import { clearHistory } from "./history";
import { refreshMarks } from "./marks";
import { refreshSavedSets } from "./savedSets";
import { supabase } from "./supabase";

export function reloadAccountData(): Promise<void> {
  return Promise.all([refreshCollection(), refreshMarks(), refreshSavedSets()]).then(() => undefined);
}

// Сесія могла закінчитися сама (токен відкликано, акаунт видалено з іншого пристрою) — теж перечитуємо.
// «Нещодавно переглянуті» живуть лише на пристрої: після виходу чистимо, щоб наступна людина не бачила чужої історії.
supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    setTimeout(() => {
      void clearHistory();
      void reloadAccountData();
    }, 0);
  }
});
