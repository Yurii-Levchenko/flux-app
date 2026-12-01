# app/ — застосунок Mintbinder (Expo + TypeScript)

Один код для вебу, iOS і Android. Expo SDK 58 — останній: Expo Go з App Store і Google Play відкриває лише останню версію SDK.

## Екрани

| Файл | Екран |
|---|---|
| `app/index.tsx` | Фото картки → скан (`POST /scan`) → вибір правильної картки |
| `app/card/[id].tsx` | Ціна з джерелом (`GET /price`), порада «грейдити чи ні» (`POST /grade-advice`), додати в колекцію |
| `app/portfolio.tsx` | Колекція і її вартість (`GET /portfolio`), видалення |
| `src/api.ts` | Клієнт API: `X-Device-Id`, тайм-аут 70 с (Render засинає), помилки за `code` |
| `src/deviceId.ts` | ID пристрою: генеруємо один раз, зберігаємо в `AsyncStorage` (у вебі — `localStorage`) |

Контракт API — [`../api/CONTRACT.md`](../api/CONTRACT.md). Реєстрації немає: портфель прив'язаний до ID пристрою.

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
- **Expo Go:** опубліковане оновлення (`eas update`) відкривається скануванням QR у Expo Go, без нашого акаунта і без запущеного ноутбука.
