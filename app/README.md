# app/ — застосунок Mintbinder (Expo + TypeScript)

Один код для вебу, iOS і Android. Expo SDK 58 — останній: Expo Go з App Store і Google Play відкриває лише останню версію SDK.

## Екрани

Дизайн — за брендингом Mintbinder (`branding.pdf`, Дарина): кольори `#1B4284` · `#F0DD9B` · `#F6C868` · `#87AEC2` · `#6793E6`, шрифт Nunito, лого — `assets/logo-icon.png`. Структуру екранів взяли за референсами з Collector (кольори, лого й тексти наші).

| Файл | Екран |
|---|---|
| `app/(tabs)/index.tsx` | Home: вартість колекції, Fresh Catch, нещодавно переглянуті, Events, Atlas, Alerts, Pro |
| `app/(tabs)/collection.tsx` | Collection: Cards / Slabs / Saved (вішліст і теги) / Sealed (`GET /portfolio`, `GET /marks`) |
| `app/(tabs)/sets.tsx`, `app/set/[id].tsx` | Сети (англійські й японські), прогрес збору, фільтри (серія, сортування, лише основні сети); у сеті — пошук за назвою або номером |
| `app/(tabs)/search.tsx` | Пошук карток і сетів, популярні картки з живими цінами, фільтри й сортування |
| `app/scan.tsx` | Камера-сканер (`POST /scan`), вибір правильної картки |
| `app/card/[id].tsx` | Ціна з джерелом (`GET /price`), порада «грейдити чи ні», додати як raw або слаб (PSA/BGS/CGC), зберегти у вішліст, теги |
| `app/(tabs)/events.tsx` | Events (референс — Luma): стрічка за днями або карта, пошук, фільтри, «мої» (Going / Invited / Hosting / Past), міста |
| `app/event/[id].tsx`, `event/new.tsx`, `event/edit/[id].tsx`, `event/invite/[id].tsx` | Івент: деталі, карта, RSVP, гості; створення й редагування; запрошення друзів |
| `app/city/[name].tsx`, `app/user/[handle].tsx`, `app/friends.tsx` | Івенти міста; публічний профіль; друзі й мій профіль |
| `app/saved.tsx`, `app/history.tsx`, `app/onboarding.tsx` | Збережені картки; нещодавно переглянуті (лише на пристрої); онбординг (3 слайди) |
| `app/settings.tsx` | Pro, акаунт, друзі, збережені, тема (System / Light / Dark), валюта цін, сповіщення, онбординг, підтримка, юридичне |
| `app/pro.tsx` | Демо-пейвол: $7,99/міс або $59,99/рік, trial 7 днів [гіпотеза з KB]. Оплата не підключена |
| `app/atlas.tsx`, `app/alerts.tsx` | Atlas (покемони Kanto, тренери, художники); цінові сповіщення — заглушка |
| `app/profile.tsx`, `login.tsx`, `signup.tsx` | Акаунт: реєстрація і вхід через email (Supabase), вихід, видалення |
| `app/privacy.tsx`, `app/terms.tsx` | Політика конфіденційності й умови |
| `src/ui.tsx` | Дизайн-система: світла й темна палітри, шрифти, кнопки, сегменти, порожні стани |
| `src/EventsMap.tsx` (+ `.web.tsx`), `src/mapHtml.ts` | Карта: Leaflet у WebView (телефон) або iframe (веб), тайли Esri на даних OpenStreetMap, без API-ключа |
| `src/catalog.ts` | Каталог TCGdex напряму з застосунку: сети, пошук, художники (без ключа) |
| `src/api.ts` | Клієнт API: `X-Device-Id` або токен акаунта, тайм-аут 70 с (Render засинає), помилки за `code` |

Функції, яких ще немає (sealed, біндери, алерти, bulk-скан, оплата, аукціон, пропозиції обміну й купівлі), показують порожній стан і повідомлення «coming soon».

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
