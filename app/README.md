# app/ — застосунок Mintbinder (Expo + TypeScript)

Один код для вебу, iOS і Android. Expo SDK 58 — останній: Expo Go з App Store і Google Play відкриває лише останню версію SDK.

## Екрани

Дизайн — за брендингом Mintbinder (`branding.pdf`, Дарина): кольори `#1B4284` · `#F0DD9B` · `#F6C868` · `#87AEC2` · `#6793E6`, шрифт Nunito, лого — `assets/logo-icon.png`. Структуру екранів взяли за референсами з Collector (кольори, лого й тексти наші).

| Файл | Екран |
|---|---|
| `app/(tabs)/index.tsx` | Home: вартість колекції, Fresh Catch, Atlas, Alerts, Pro |
| `app/(tabs)/collection.tsx` | Collection: Cards / Sealed / Slabs / Binders (`GET /portfolio`) |
| `app/(tabs)/sets.tsx`, `app/set/[id].tsx` | Сети (англійські й японські) і прогрес їх збору; картки сету |
| `app/(tabs)/search.tsx` | Пошук карток і сетів, популярні картки з живими цінами, фільтри й сортування |
| `app/scan.tsx` | Камера-сканер (`POST /scan`), вибір правильної картки |
| `app/card/[id].tsx` | Ціна з джерелом (`GET /price`), порада «грейдити чи ні», додати як raw або слаб (PSA/BGS/CGC) |
| `app/settings.tsx` | Pro, акаунт, валюта цін (USD — TCGplayer, EUR — Cardmarket), сповіщення, підтримка, юридичне |
| `app/pro.tsx` | Демо-пейвол: $7,99/міс або $59,99/рік, trial 7 днів [гіпотеза з KB]. Оплата не підключена |
| `app/atlas.tsx`, `app/alerts.tsx` | Atlas (покемони Kanto, тренери, художники); цінові сповіщення — заглушка |
| `app/profile.tsx`, `login.tsx`, `signup.tsx` | Акаунт: реєстрація і вхід через email (Supabase), вихід, видалення |
| `app/privacy.tsx`, `app/terms.tsx` | Політика конфіденційності й умови |
| `src/ui.tsx` | Дизайн-система: кольори, шрифти, кнопки, сегменти, порожні стани |
| `src/catalog.ts` | Каталог TCGdex напряму з застосунку: сети, пошук, художники (без ключа) |
| `src/api.ts` | Клієнт API: `X-Device-Id` або токен акаунта, тайм-аут 70 с (Render засинає), помилки за `code` |

Функції, яких ще немає (sealed, біндери, алерти, bulk-скан, оплата), показують порожній стан і повідомлення «coming soon».

Контракт API — [`../api/CONTRACT.md`](../api/CONTRACT.md).

## Запуск

Потрібен Node.js LTS.

```bash
cd app
npm install
npm run web      # браузер: http://localhost:8081
npm start        # QR-код для Expo Go на телефоні (та сама Wi-Fi мережа)
```

За замовчуванням застосунок ходить на сервер `https://flux-api-6s2b.onrender.com`. Інша адреса — у `.env` (див. `.env.example`).

Щоб веб із `localhost:8081` міг звертатися до сервера, його адреса має бути в `CORS_ORIGINS` на Render.

## Як судді відкриють застосунок

- **Веб:** QR-код на адресу веб-версії — відкривається в браузері телефона без встановлення.
- **Expo Go:** опубліковане оновлення (`eas update`) відкривають лише учасники організації `fluxxx` в Expo (політика Expo з 12.05.2026). Тому суддям — веб-QR, а Expo Go — для команди і живого демо.
