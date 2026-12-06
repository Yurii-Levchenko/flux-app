---
name: Mintbinder
description: AI-сканер колекційних карток. Know the value. Seize the moment.
colors:
  navy: "#1B4284"
  navy-deep: "#122F5F"
  blue: "#6793E6"
  blue-soft: "#E6EEFC"
  steel: "#87AEC2"
  gold: "#F6C868"
  gold-dark: "#C9952B"
  cream: "#F0DD9B"
  cream-soft: "#FBF3DA"
  hero: "#1B4284"
  bg: "#FBF8F1"
  surface: "#FFFFFF"
  surface-alt: "#F3EEE2"
  raised: "#FFFFFF"
  text: "#14223D"
  muted: "#5E6B80"
  faint: "#9AA5B5"
  border: "#E8E1D2"
  ghost-bg: "#FAF7EF"
  ghost-border: "#D9D1BE"
  up: "#2F9E6E"
  up-soft: "#E3F4EC"
  down: "#D0453B"
  danger: "#C0392B"
  danger-soft: "#FDECEA"
  warn: "#B7791F"
  overlay: "rgba(18,47,95,0.35)"
  card-shadow: "#8A7650"
  on-hero: "#FFFFFF"
  night-navy: "#7FA2EC"
  night-navy-deep: "#0B1830"
  night-blue: "#8DB0F2"
  night-blue-soft: "#1D2E50"
  night-gold-dark: "#F2C25A"
  night-cream-soft: "#3A311B"
  night-bg: "#0C1424"
  night-surface: "#151F35"
  night-surface-alt: "#1E2A45"
  night-raised: "#30416A"
  night-text: "#EDF1F9"
  night-muted: "#A4AFC3"
  night-faint: "#6C7891"
  night-border: "#27344F"
  night-ghost-bg: "#111B2E"
  night-ghost-border: "#33425F"
  night-up: "#46C58E"
  night-up-soft: "#14382A"
  night-down: "#F07167"
  night-danger-soft: "#3B1E22"
  night-warn: "#E6A548"
  night-overlay: "rgba(0,0,0,0.6)"
  night-primary-button: "#3B6BD0"
typography:
  display:
    fontFamily: "Nunito_900Black, Nunito, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 900
    letterSpacing: "-0.5px"
  headline:
    fontFamily: "Nunito_900Black, Nunito, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 900
    letterSpacing: "-0.5px"
  title:
    fontFamily: "Nunito_800ExtraBold, Nunito, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 800
  title-sm:
    fontFamily: "Nunito_800ExtraBold, Nunito, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 800
  body:
    fontFamily: "Nunito_600SemiBold, Nunito, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  body-muted:
    fontFamily: "Nunito_600SemiBold, Nunito, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  button:
    fontFamily: "Nunito_800ExtraBold, Nunito, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 800
  label:
    fontFamily: "Nunito_700Bold, Nunito, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
  group-label:
    fontFamily: "Nunito_800ExtraBold, Nunito, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 800
    letterSpacing: "1.4px"
rounded:
  icon-tile: "8px"
  tile: "12px"
  input: "14px"
  field: "16px"
  card: "20px"
  empty: "24px"
  sheet: "28px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.on-hero}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "15px 18px"
  button-primary-small:
    padding: "10px 14px"
  button-gold:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.navy-deep}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "15px 18px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "15px 18px"
  button-ghost:
    textColor: "{colors.navy}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "15px 18px"
  icon-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    size: "40px"
  icon-button-dark:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.gold}"
    rounded: "{rounded.pill}"
    size: "40px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 14px"
  chip-active:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.on-hero}"
  segmented:
    backgroundColor: "{colors.surface-alt}"
    rounded: "{rounded.pill}"
    padding: "4px"
  segmented-active:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "8px 6px"
  pill-navy:
    backgroundColor: "{colors.blue-soft}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "3px 8px"
  pill-up:
    backgroundColor: "{colors.up-soft}"
    textColor: "{colors.up}"
    rounded: "{rounded.pill}"
    padding: "3px 8px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "16px"
  card-hero:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.on-hero}"
    rounded: "{rounded.card}"
    padding: "20px"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    height: "48px"
    padding: "0 14px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.input}"
    padding: "12px 14px"
  list-group:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  list-row:
    textColor: "{colors.text}"
    padding: "13px 14px"
    height: "52px"
  empty-state:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.empty}"
    padding: "20px"
  bottom-nav:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.sheet}"
    height: "64px"
  bottom-nav-active:
    backgroundColor: "{colors.blue-soft}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
  scan-button:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.navy-deep}"
    rounded: "{rounded.pill}"
    size: "66px"
  sheet:
    backgroundColor: "{colors.bg}"
    rounded: "{rounded.sheet}"
---

# Design System: Mintbinder

## Overview

**Creative North Star: "Біндер колекціонера"**

Mintbinder виглядає як добре доглянутий альбом для карток: теплий кремовий папір сторінок (`bg`), білі кишені-картки (`surface`), фірмовий темно-синій як обкладинка і золото як позначка цінності. Інтерфейс м'який і дружній: усе, що натискається, має форму «таблетки» (999px), контейнери — великі заокруглення 20–28px, шрифт Nunito у важких накресленнях (800–900) робить цифри цін упевненими й трохи ігровими, без холодності фінтеху.

Щільність помірна, один стовпчик на мобільній ширині: контент обмежений 640px і центрований, тож веб на десктопі лишається «телефоном посередині». Ієрархію тримають вага шрифту й колір, а не лінії: розділювачі — лише hairline у групах налаштувань, картки відділяються м'якою теплою тінню. Синій відповідає за дію й навігацію, золото — за головну дію скану та цінність, зелений і червоний — лише за рух ціни.

Дві теми — рівноправні. Темна — не чорна, а глибокий нічний синій (`night-bg`), акценти бренду в ній світлішають, щоб читатися; при цьому `hero` (банери, обкладинки, активні чипи) у темній темі лишається фірмовим #1B4284.

**Key Characteristics:**
- Кремове тло, білі картки, синя «обкладинка» `hero`, золотий скан.
- Таблетки для всіх інтерактивних елементів; великі м'які радіуси для контейнерів.
- Nunito 600–900; цифри цін — Black із від'ємним трекінгом.
- Тепла м'яка тінь замість ліній.
- Мотив колекційної картки (пропорції 63×88 мм, пунктирні «заготовки», золота рамка) у станах завантаження й порожнечі.

## Colors

Теплий кремово-паперовий нейтраль під фірмову пару «темно-синій + золото» з бренду; усе, що поза брендом, — приглушені похідні.

Палітра живе в `src/ui.tsx` як два об'єкти `light` / `dark` однакової форми (`Palette`); компоненти беруть кольори лише через `colors.*`. У frontmatter токени світлої теми мають імена без префікса, темної — з префіксом `night-` (у коді це той самий ключ у `dark`, напр. `night-bg` = `dark.bg`). Ключі, яких немає з `night-`, однакові в обох темах (`steel`, `gold`, `cream`, `hero`).

### Primary
- **Фірмовий темно-синій / Mintbinder Navy** (`navy`, `hero`): колір бренду (фіксований, власник — брендинг-дизайнер). `navy` — текст посилань, іконки дій, активні стани, заливка primary-кнопки. `hero` — той самий синій для «обкладинок»: банер вартості колекції, активний чип, обкладинка біндера, картка-лоадер; у темній темі не змінюється. У темній темі `navy` світлішає (`night-navy`), щоб текст читався, а primary-кнопка й увімкнений Switch беруть `night-primary-button`.
- **Глибокий синій** (`navy-deep`): тіні під синіми елементами, тло тосту, текст і іконка на золотій кнопці.

### Secondary
- **Золото колекціонера / Collector Gold** (`gold`): фірмовий (фіксований). Кнопка скану в нижній панелі, `Button variant="gold"` для головної дії «Scan your first card», бейдж сповіщень, рамка й іскра на картці-лоадері, іскри `sparkles` у порожніх станах, іконка на темній `IconButton`.
- **Темне золото** (`gold-dark`): золото, що читається як текст на світлому: «Reset» у шторці, тон `Pill gold`.
- **Крем** (`cream`, `cream-soft`): фірмовий крем (фіксований) — підпис «Collection value» на `hero`; `cream-soft` — м'яке тло золотих пігулок і вибраних станів.

### Tertiary
- **Небесний / Sky Blue** (`blue`, `blue-soft`): фірмовий (фіксований). `blue` — друга половина словесного знака «binder», плитка Atlas. `blue-soft` — тло активної вкладки нижньої панелі й `Pill navy`.
- **Сталевий / Steel** (`steel`): фірмовий (фіксований). Другорядний текст на `hero` (кількість карток), іконки в пунктирних картках порожніх станів, кільця біндера.

### Neutral
- **Кремовий папір** (`bg`): тло всіх екранів і шторок.
- **Біла кишеня** (`surface`): картки, поля, групи списків, нижня панель, вторинні кнопки.
- **Пергамент** (`surface-alt`): доріжка сегментованого перемикача, натиснутий рядок списку, тон `Pill muted`.
- **Піднятий** (`raised`): активний сегмент; у світлій темі білий, у темній помітно світліший за доріжку.
- **Чорнило** (`text`): основний текст. **Сірий графіт** (`muted`): підписи й другорядний текст. **Пил** (`faint`): плейсхолдери, шеврони, лічильники, вимкнений «Reset».
- **Рамка** (`border`): обведення полів, чипів, вторинних кнопок, ручка шторки, hairline у списках.
- **Заготовка** (`ghost-bg`, `ghost-border`): пунктирні картки й кишені біндера в порожніх станах.
- **Затемнення** (`overlay`): підкладка під шторками (синє, не чорне, у світлій темі).
- **Тепла тінь** (`card-shadow`): колір тіні карток, коричнювато-теплий у світлій темі, чорний у темній.

### Сигнальні
- **Зростання** (`up`, `up-soft`) і **падіння** (`down`, `danger-soft`): лише рух ціни й P&L (`Pill up/down`, графік). **Небезпека** (`danger`): `ErrorBox`, `Button variant="danger"`. **Попередження** (`warn`).

### Named Rules
**The Brand Is Fixed Rule.** Фірмові кольори (#1B4284, #F6C868, #F0DD9B, #87AEC2, #6793E6) і лого належать брендинг-дизайнеру. Їх не змінюють, не відтінюють «на око» і не додають нових фірмових кольорів без підтвердження власника продукту.

**The Only Through `colors` Rule.** Колір у компоненті — лише `colors.<ключ>`. Новий колір спершу додається в обидві палітри (`light` і `dark`), потім використовується.

**The White Only On Hero Rule.** Білий текст (`#FFFFFF`) дозволено лише на `colors.hero` і на заливках, які в коді вже несуть білий передній план: primary-кнопка, активний чип, кольорова іконкова плитка `ListRow`. На будь-якому іншому тлі текст — `text` / `navy`.

**The Gold Means Value Rule.** Золото — головна дія скану та позначка цінності. На екрані одна золота кнопка.

## Typography

**Display Font:** Nunito (Black 900 / ExtraBold 800, через `@expo-google-fonts/nunito`)
**Body Font:** Nunito (SemiBold 600 / Bold 700)

**Character:** Одна округла гуманістична гарнітура в широкому діапазоні ваг: Black для цін і заголовків вкладок, SemiBold для тексту. Регулярне накреслення 400 майже не використовується — текст за замовчуванням щільніший, ніж зазвичай.

### Hierarchy
- **Display** (900, 32px, трекінг -0.5): великі числа — вартість колекції, ціна картки (`styles.big`). На банері вартості й екрані картки збільшується до 38px.
- **Headline** (900, 30px, трекінг -0.5): заголовок вкладки в `LargeHeader` (`styles.h1`); назва картки й заголовки входу — 26px.
- **Title** (800, 20px): заголовок секції `SectionHeader` і порожнього стану (`styles.h2`).
- **Title small** (800, 16px): заголовок у картці, шторці (`styles.h3`).
- **Body** (600, 15px): основний текст (`styles.body`); у рядку списку — 700.
- **Body muted** (600, 13px, `muted`): підписи (`styles.muted`).
- **Label** (700, 13px): чипи, сегменти, «See all» (15px).
- **Group label** (800, 11px, трекінг 1.4, ВЕРХНІЙ РЕГІСТР, `faint`): лише підпис групи `ListGroup` у списках налаштувань і друзів (`SectionLabel`).
- **Мікро** (800, 11px): текст `Pill`, підписи вкладок нижньої панелі (активна 800, неактивна 600).

### Named Rules
**The Heavy Numbers Rule.** Гроші завжди Black 900 з трекінгом -0.5 і форматуються лише через `money()` (Intl, вузький символ валюти); відсутнє значення — «—».

**The Group Label Only Rule.** Uppercase-трекінговий `SectionLabel` — підпис групи рядків списку, як у системних налаштуваннях. Над звичайними секціями екрана — `SectionHeader` (20px, без верхнього регістру).

## Layout

Мобільний один стовпчик. Вміст екрана — `styles.content`: відступ 16px, проміжок між блоками 12px, ширина до 640px з центруванням, знизу 120px під плаваючу панель. `LargeHeader` — та сама ширина 640px, відступ зверху = safe-area + 12px. Шторки теж обмежені 640px, нижня панель — 94% ширини до 520px.

Ритм відступів — 4 / 8 / 12 / 16 / 20px; внутрішній відступ картки 16px (банер `hero` — 20px), порожнього стану 20px. Сітки карток (`CardGrid`) — 3 в рядок на головній. Перевірка — на ширині 375×812, обидві теми, обидві мови.

## Elevation & Depth

Гібрид: тональні шари (кремове тло → біла картка → пергаментна доріжка) плюс м'які розмиті тіні без зміщення вбік. Тіні передають «картка лежить на сторінці», а не структуру; ліній майже немає.

### Shadow Vocabulary
- **Картка** (`shadowColor: card-shadow, opacity 0.08 (темна 0.3), radius 12, offset 0/3, elevation 1`): `Card`, банер `hero`.
- **Дія** (`styles.shadow`: `shadowColor: navy-deep, opacity 0.18, radius 10, offset 0/4, elevation 3`): primary-кнопка; нижня панель (opacity 0.12), кнопка скану (0.28).
- **Сегмент** (`card-shadow, opacity 0.12, radius 6`): активний сегмент `Segmented`.
- **Лоадер** (`card-shadow, opacity 0.25, radius 10, offset 0/6`): картка в `Loading`.

### Named Rules
**The Soft Lift Rule.** Тіні лише м'які й розмиті, вертикальне зміщення 3–6px, колір — `card-shadow` або `navy-deep`. Жорстких зміщених тіней немає.

## Shapes

Округла, «тактильна» мова форм. Усе інтерактивне — таблетка або коло (999px): кнопки, чипи, сегменти, пігулки, `IconButton` 40px, кнопка скану 66px, індикатор активної вкладки. Контейнери — великі радіуси: картка й група списку 20px, порожній стан 24px, нижня панель і верх шторки 28px. Поля: пошук 16px, звичайне поле 14px. Дрібні елементи: іконкова плитка в списку 8px, плитки «Explore» 12px.

Мотив колекційної картки: прямокутник у пропорціях 63×88 мм (лоадер 78×109, радіус 9, золота рамка 3px із внутрішньою тонкою рамкою) і пунктирні «заготовки» (обведення 2px dashed `ghost-border`, радіус 14), нахилені на -9° / +5°. Лого `assets/logo-icon.png` — заокруглення 22% розміру, `LogoBadge` — 25%.

## Components

### Buttons
Упевнені, повні таблетки з важким підписом.
- **Shape:** таблетка (999px), рамка 1px того ж кольору, відступ 15/18px; `small` — 10/14px і 14px шрифт. Іконка Ionicons 18px (16 у small) з проміжком 8px.
- **Primary:** заливка `navy` (у темній — `night-primary-button`), білий підпис, тінь «Дія».
- **Gold:** заливка `gold`, підпис `navy-deep` — лише головна дія скану.
- **Secondary:** `surface` з рамкою `border`, підпис `navy`. **Ghost:** прозора, підпис `navy`. **Danger:** `surface`, рожева рамка, підпис `danger`.
- **States:** натиснута — opacity 0.85 і scale 0.99; вимкнена / завантаження — opacity 0.5, замість підпису `ActivityIndicator`.
- **IconButton:** коло 40px, `surface` з рамкою, іконка 20px `navy`; варіант `dark` — `hero` з золотою іконкою; бейдж — золота крапка 8px. Обов'язковий `label` для доступності. У шапці екрана обгортається в `HeaderAction`.

### Chips
- **Style:** таблетка, `surface` з рамкою `border`, текст 13px Bold `text`, відступ 8/14px.
- **State:** вибраний — заливка й рамка `hero`, білий текст. Фільтри, теги, вибір у формі івенту.

### Segmented
Перемикач-таблетки на доріжці `surface-alt` (відступ 4px); активний сегмент — `raised` з легкою тінню і текстом `navy` ExtraBold, неактивні — `muted` Bold 13px; опційні іконка й лічильник `faint`. Використовується для теми й мови в Settings.

### Pills
Маленькі статуси: таблетка, відступ 3/8px, 11px ExtraBold. Тони: `navy` (`blue-soft`/`navy`), `gold` (`cream-soft`/`gold-dark`), `up`, `down`, `muted`. Рух ціни — зі стрілкою ▲/▼.

### Cards / Containers
- **Corner Style:** 20px.
- **Background:** `surface`; банер вартості колекції — `hero` з підписом `cream`, сумою білим 38px і кількістю `steel`.
- **Shadow Strategy:** «Картка» (див. Elevation).
- **Border:** немає.
- **Internal Padding:** 16px, проміжок 6px; `hero`-банер 20px.
- **ListGroup / ListRow:** біла група 20px з обрізанням; рядок мін. 52px, відступ 13/14px, іконкова плитка 28px (радіус 8) з тінтом і білою іконкою 16px, підпис Bold 15px, значення `muted`, шеврон `faint` або `Switch` (доріжка `navy`); hairline-розділювач `border`; натиснутий рядок — `surface-alt`.

### Inputs / Fields
- **SearchField:** висота 48px, `surface`, рамка `border`, радіус 16px, іконка пошуку й очищення `faint` 18px, текст 16px SemiBold.
- **Input** (`styles.input`): радіус 14px, рамка `border`, відступ 12/14px, текст 16px.
- **Focus:** у вебі браузерний контур прибрано (`outlineStyle: none`); окремого стану фокусу поля немає.
- **Error:** `ErrorBox` — `danger-soft`, радіус 16px, іконка `alert-circle` і текст `danger`, опційна secondary-кнопка «Try again».

### Navigation
- **LargeHeader:** заголовок вкладки Headline 30px ліворуч, `IconButton` праворуч.
- **BottomNav:** плаваюча біла панель (висота 64px, радіус 28px, рамка `border`, тінь «Дія» 0.12), чотири вкладки Home · Collection · [скан] · Sets · Events. Активна вкладка — заповнена іконка `navy` на таблетці `blue-soft` і підпис 11px ExtraBold; неактивна — контурна іконка й підпис `muted`. Показується й поверх екранів сету та картки (`StackBottomNavGate`).
- **Кнопка скану:** золоте коло 66px по центру, піднесене над панеллю, обідок 4px кольору `bg`, іконка `scan` 28px `navy-deep`, тінь 0.28; натиснута — scale 0.96.
- **Жести:** свайп між вкладками й від краю назад (`SwipeNav`).

### Sheets
Нижня шторка `SheetModal`: тло `bg`, верхні кути 28px, до 88% висоти, ширина до 640px, затемнення `overlay`, сіра ручка 40×5px. Закривається свайпом униз (поріг 90px або флік) і тапом по затемненню. `Sheet` для фільтрів: шапка «Cancel» (secondary small) · заголовок h3 · «Reset» `gold-dark`, внизу primary-кнопка «Show results».

### Loading (signature)
Картка-лоадер: прямокутник `hero` 78×109 у пропорціях колекційної картки, золота рамка 3px і внутрішня тонка рамка, іскра `sparkles` золотом; гойдається (−5px, нахил −5°…3°) і по ній пробігає білий відблиск, цикл 1600 мс ease-in-out. Через 8 с з'являється підказка, що сервер прокидається. Використовується замість системного спінера на всіх екранах.

### Empty State (signature)
Біла плашка радіусом 24px: ілюстрація з двох пунктирних «заготовок» карток (нахил −9° і +5°) з іконкою `steel` і золотою іскрою, або розгорнутий біндер (обкладинка `hero`, сторінки з дев'ятьма пунктирними кишенями, кільця `steel`). Під нею — Title 20px, текст `muted` до 300px і дії (зазвичай gold + secondary).

### Logo
`Logo` — іконка `logo-icon.png` (картки з зіркою, версія 06.12.2026; квадрат на весь розмір, кути заокруглює код) + словесний знак Black «mint» (#001A44; у темній темі — колір `text`) і «binder» (#1F5AEA; у темній темі — `blue`), трекінг -0.6. У темній темі іконка має рамку 1px `border`, щоб темно-синій край не зливався з тлом. `LogoBadge` — іконка з радіусом 25%. Повне лого зі слоганом — `assets/logo-full.png` (для документів). Лого фіксоване брендингом: не перемальовувати, не перефарбовувати.

## Do's and Don'ts

### Do:
- **Do** бери кольори лише з `colors.*` і додавай новий колір одразу в обидві палітри `light` / `dark`.
- **Do** використовуй готові компоненти `src/ui.tsx` (`Button`, `IconButton`, `Chip`, `Segmented`, `SectionHeader`, `EmptyState`, `Loading`, `ListRow`, `Pill`, `Card`, `SearchField`) і шторки лише через `Sheet` / `SheetModal`.
- **Do** роби все інтерактивне таблеткою (999px), контейнери — 20px, шторки й нижню панель — 28px.
- **Do** показуй гроші Black 900 через `money()`, рух ціни — лише `up` / `down`.
- **Do** став `hero` під банери й обкладинки — він лишається фірмово-синім і в темній темі.
- **Do** перевіряй кожну зміну на 375×812 у світлій і темній темах та обох мовах; усі тексти — через `t` / `tn` / `tc` / `tk`.

### Don't:
- **Don't** змінюй фірмові кольори, лого чи словесний знак без підтвердження власника бренду.
- **Don't** хардкодь кольори в екранах; білий текст — лише на `hero` і заливках, що вже його несуть (primary-кнопка, активний чип, іконкова плитка).
- **Don't** став більше однієї золотої кнопки на екран — золото означає скан і цінність.
- **Don't** використовуй чорне тло в темній темі — лише нічний синій `night-bg`.
- **Don't** додавай жорсткі зміщені тіні або лінії-розділювачі між картками; глибина — тоном і м'якою тінню.
- **Don't** став uppercase-трекінговий `SectionLabel` над звичайними секціями екрана — лише над групою рядків списку.
- **Don't** використовуй системний спінер замість `Loading` і текст «coming soon» замість схованої функції.
