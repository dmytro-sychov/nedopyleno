# Chrome Web Store Listing — Недопилено

> Last Updated: 2026-12-24

## Store Listing

**Extension Name** [REQUIRED]
Недопилено

**Short Description** [REQUIRED]
Зручний каталог залишків плитних матеріалів та стільниць ВіЯр з фото, цінами сайту, розрахунком вигоди й фільтрами.

**Detailed Description** [REQUIRED]
Переглядайте прайс-лист залишків ВіЯр у форматі сучасного інтернет-магазину замість таблиць Excel.

Розширення автоматично завантажує актуальний файл залишків для вашого вибраного міста на сайті viyar.ua (або дозволяє відкрити локальний файл .xlsx), групує однакові декори за кодом товару та підтягує фото й актуальну ціну з каталогу.

Основні можливості:
Автоматичне завантаження файлу залишків для активного міста з вашої сесії браузера без засмічення папки «Завантаження»
Підтримка всіх аркушів прайсу та збереження розділів (Залишки ДСП, МДФ, Стільниці, Компакт-плита тощо)
Групування всіх доступних шматків за кодом товару з точними розмірами, товщиною, штрихкодами та розрахунком ціни за м² або м.п.
Автоматичне підвантаження фото товарів, перерахунок ціни сайту в одиниці за м² або м.п. та відображення відсотка вигоди
Позначка «Чистий розмір» для товарів із відповідною опцією на сайті
Пошук за кодом, назвою та розмірами, фільтри за брендом, розділом, товщиною та згорнутий фільтр за потрібним розміром (від/до за довжиною, шириною та площею)
Відстеження потрібних залишків за розкладом із фоновою перевіркою прайсу та сповіщеннями про знайдені шматки
Світла і темна теми оформлення (автоматично або вручну) та локальне кешування в браузері

Як користуватися:
1. Натисніть іконку розширення на панелі інструментів браузера, щоб відкрити каталог у новій вкладці.
2. Натисніть «Завантажити залишки з viyar.ua» або перетягніть локальний файл .xlsx.
3. Використовуйте вкладки аркушів, пошук і фільтри для підбору потрібного матеріалу.

Приватність:
Усі дані обробляються та зберігаються виключно локально у вашому браузері. Розширення не збирає персональні дані та не надсилає жодної інформації на сторонні сервери.

**Category** [REQUIRED]
Shopping

**Single Purpose** [REQUIRED]
Converts Viyar city-specific remnants Excel price lists into an interactive, searchable product card catalog enriched with product photos and prices from viyar.ua.

**Primary Language** [REQUIRED]
Ukrainian

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `public/icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 or 640×400 | ⬜ Not created | |
| Screenshot 2 [RECOMMENDED] | 1280×800 or 640×400 | ⬜ Not created | |
| Small Promo Tile [RECOMMENDED] | 440×280 | ⬜ Not created | |

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Stores user preferences (cache TTL, theme, page size, concurrency) locally across sessions. |
| `tabs` | permissions | Opens or focuses the dedicated catalog tab when the toolbar icon is clicked, and temporarily opens a background viyar.ua tab if needed to acquire the city-specific remnants file. |
| `scripting` | permissions | Runs a minimal, one-time script in the viyar.ua tab to read the user's active city selection and request the remnants Excel export URL using the active browser session. |
| `alarms` | permissions | Schedules periodic background checks of the remnants price list when the user enables the remnant watchlist. |
| `notifications` | permissions | Displays desktop notifications when a scheduled background check finds a remnant matching the user's saved watchlist criteria. |
| `https://viyar.ua/*` | host_permissions | Required to request the city-specific remnants export link and query product photos, prices, and page URLs from viyar.ua. |
| `https://orders-pdf-bucket.s3.eu-central-1.amazonaws.com/*` | host_permissions | Required to download the remnants .xlsx file hosted on Viyar's official S3 export bucket directly into memory without cluttering the user's Downloads folder. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://github.com/dmytro-sychov/nedopyleno/blob/main/PRIVACY.md

**Homepage URL** [RECOMMENDED]
https://github.com/dmytro-sychov/nedopyleno

**Support URL** [RECOMMENDED]
https://github.com/dmytro-sychov/nedopyleno/issues

## Distribution

**Visibility**: Public
**Regions**: All regions

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.0 | 2026-12-24 | Initial release: auto Excel acquisition, Web Worker parser, site enrichment with unit price conversion & "Чистий розмір" badge, collapsible min/max size filter, Ukrainian Card Grid UI, IndexedDB cache. | Draft |
