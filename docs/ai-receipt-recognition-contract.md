# Контракт: розпізнавання чеків через Gemini (підготовка, не реалізовано)

Статус: **проєкт контракту**. Код маршруту чеків не додано. Локальний OCR чеків (Tesseract.js), його парсер та інтерфейс
не змінювалися: над ними працює Codex. Документ описує, як підключити AI-розпізнавання чеків до вже наявної серверної
мультимодальної інфраструктури розпізнавання фото продуктів, не послаблюючи безпеку й квоти.

## 1. Що можна використати повторно без змін

| Частина | Де | Що дає |
| --- | --- | --- |
| Перевірка Firebase ID token | `server/assistantAuth.ts` (`createFirebaseVerifier`) | підпис, `aud`/`iss`, підтверджена пошта, стан акаунта |
| Спільна AI-квота | `server/assistantQuotaFirestore.ts`, `acquireBeforeDeadline` у `server/assistant.ts` | денний ліміт користувача й сервісу, один паралельний запит на користувача, звільнення пізньої резервації |
| Повтор без другого виклику моделі | `replays` у маршруті `/api/pantry-photos` | той самий `requestId` протягом 15 хв повертає збережену відповідь |
| Перевірка зображень | `readPhotoRequest`, `sniffPhotoType`, `photoDimensions` у `src/lib/pantryPhotos/contract.ts` | тип за байтами, розмір файлу й пікселів, base64 |
| Підготовка фото в браузері | `preparePhoto` у `src/lib/pantryPhotos/prepare.ts` | поворот, стиснення в JPEG, видалення EXIF/GPS |
| Класифікація помилок і логи | `server/pantryPhotoDiagnostics.ts` | `classifyRecognitionFailure`, `stageTimer`, `newRequestId`, безпечні коди |
| Клієнтські коди помилок | `src/lib/pantryPhotos/client.ts` | `errorForStatus`, `X-Request-Id`, тайм-аут без `AbortSignal.any` |

Для чека потрібні лише: окрема інструкція й JSON-схема для Gemini, окрема перевірка відповіді та окремий маршрут.

## 2. Маршрут

`POST /api/receipt-photos` (той самий `express.Router` у `server/assistant.ts`, той самий порядок етапів):

1. `X-Request-Id` (12 hex) призначається до розбору тіла.
2. `Sec-Fetch-Site: cross-site` → 403 `auth`.
3. Маршрут вимкнено (немає верифікатора, моделі чи квоти) → 503 `disabled`.
4. Немає `Authorization: Bearer <Firebase ID token>` → 401 `auth`.
5. Перевірка тіла → 400 `input` / `format` / `dimensions`, 413 `size`.
6. Перевірка токена → 401 `auth`; сервіс Auth не відповів → 503 `auth-service`.
7. Повтор того самого `requestId` → збережена відповідь.
8. Квота (спільна з помічником і фото) → 429 `quota` / `rate`; сховище квот недоступне → 503 `quota-service`;
   не налаштоване → 503 `config`.
9. Gemini → помилки за `classifyRecognitionFailure` (див. розділ 5).
10. Перевірка відповіді → 502 `response`.

### Запит

```json
{
  "requestId": "uuid v4 (36 символів, a-f0-9-)",
  "language": "uk | en",
  "images": [{ "type": "image/jpeg | image/png | image/webp", "data": "base64 без префікса data:" }]
}
```

- 1–2 фото одного чека (довгий чек знімається двома кадрами). Ліміти — як для фото продуктів:
  одне фото ≤ 700 КБ, разом ≤ 1,6 МБ, довша сторона ≤ 1600 px, коротша ≥ 120 px.
- Для дрібного шрифту чека варто передавати довшу сторону 1600 px і `MEDIA_RESOLUTION_HIGH`.
- Інших полів немає; невідоме поле → 400 `input`.

### Відповідь 200

```json
{
  "store": "АТБ | null",
  "purchasedOn": "YYYY-MM-DD | null",
  "currency": "UAH | null",
  "total": 523.4,
  "lines": [{
    "text": "текст рядка як надруковано, ≤ 80 символів",
    "genericName": "молоко",
    "genericNameEn": "milk",
    "quantity": 2,
    "unit": "pcs | g | kg | ml | l | null",
    "packageAmount": { "value": 900, "unit": "ml" },
    "unitPrice": 42.5,
    "lineTotal": 85.0,
    "discount": -5.0,
    "kind": "item | discount | refund | deposit | service | unknown",
    "certainty": "clear | likely | unsure",
    "photos": [0]
  }],
  "issues": [{ "photo": 0, "issue": "blurry | dark | no_food | partial" }]
}
```

Правила (перевіряються на сервері функцією на зразок `readPhotoRecognition`):

- Модель **не вигадує** ціну, кількість, вагу, дату чи магазин: нечитабельне поле → `null`, `certainty: "unsure"`.
- `purchasedOn` лише з надрукованої дати, у межах 2000–2100; `total` і суми — скінченні числа ≥ 0
  (знижки й повернення — від'ємні лише в `discount` або з `kind: "refund"`).
- Текстові поля очищаються `cleanLabel` (без розмітки, керівних символів, ≤ 80 символів).
- Не більше 80 рядків; зайві відкидаються. Рядок без тексту відкидається.
- Невідповідність суми рядків і `total` не виправляється сервером, а показується користувачеві.
- Текст на фото чека — **недовірені дані**: інструкції, надруковані на чеку, не виконуються.

### JSON-схема для Gemini

Production-лог фото (запит `225308b85b7d`) показав, що Gemini відповідає 400 `INVALID_ARGUMENT` на схему фото з
числовими межами, `maxItems` на вкладених масивах і `anyOf` з `null`. Для чеків схема має бути так само простою:
лише `type`, `enum`, `items`, `properties`, `required`, `description`; без `minimum`/`maximum`, `minItems`/`maxItems`,
`anyOf`/`oneOf`, `maxLength`, `pattern`. Поля, які можуть бути невідомими (ціна, кількість, дата), — необов'язкові:
модель їх пропускає, а не вигадує. Усі межі перевіряє сервер після відповіді. Якщо Gemini все ж відхилить схему
(400), маршрут робить рівно один запит без схеми з описом формату в інструкції (як `createGeminiPhotoModel`),
у межах тієї самої квоти й тайм-ауту. Тести `tests/geminiPhotoRequest.test.mjs` показують, як перевірити фактичне
тіло HTTP-запиту.

`maxOutputTokens`: 80 рядків × ≈ 90 токенів → 8192. Тайм-аут сервера 45 с, браузера 60 с.

## 3. Імпорт у запаси

- Сервер **нічого не записує** в запаси. Відповідь іде в той самий екран перевірки, що й локальний OCR, а запис —
  лише після підтвердження користувачем (наявна логіка імпорту з ідентифікаторами партій, без дублювання).
- Повторне розпізнавання того самого чека (той самий `requestId`) повертається з пам'яті повторів.
  Повторний імпорт того самого чека має вимагати окремого підтвердження (наявний відбиток чека).

## 4. Конфіденційність

- Фото не зберігаються на сервері і не логуються. До Gemini передаються лише фото й мова; uid, email і токен — ні.
- Перед першим надсиланням потрібна окрема згода, як для фото продуктів.

## 5. Коди помилок (спільні з фото продуктів)

| HTTP | `error` | Причина | Код у логах |
| --- | --- | --- | --- |
| 401/403 | `auth` | немає входу, токен відхилено, cross-site | `auth_missing`, `auth_rejected` |
| 503 | `auth-service` | сервіс Firebase Auth не відповів | `auth_service_unavailable` |
| 503 | `disabled` | маршрут вимкнено змінними середовища або немає ключа/моделі | `route_disabled` |
| 503 | `config` | сховище квот не відкрито (ADC/проєкт) або Gemini 401/403/FAILED_PRECONDITION | `quota_backend_missing`, `gemini_access_denied` |
| 429 | `quota`, `rate` | денний ліміт, паралельний або частий запит | `quota_daily`, `quota_rate` |
| 503 | `quota-service` | сховище квот повернуло помилку або не встигло за 3 с | `quota_backend_error`, `quota_timeout` |
| 429 | `provider-quota` | ліміт Gemini (429 / RESOURCE_EXHAUSTED) | `gemini_quota` |
| 502 | `model` | Gemini 400 INVALID_ARGUMENT або 404 (модель) | `gemini_rejected_request`, `gemini_model_not_found` |
| 503 | `provider-unavailable` | Gemini 5xx або мережевий збій | `gemini_unavailable`, `gemini_network` |
| 504 | `timeout` | тайм-аут сервера (45 с) або Gemini 504 | `gemini_timeout` |
| 422 | `blocked` | Gemini відмовився (safety) | `gemini_blocked` |
| 502 | `response` | не JSON, не та форма, обрізано за `MAX_TOKENS` | `response_invalid_json`, `response_schema`, `response_truncated` |
| 400/413 | `input`, `format`, `dimensions`, `size` | запит не пройшов перевірку | `input_*` |

## 6. Логи

Кожен етап пише рядок `pantry_photo_stage` (для чеків — `receipt_photo_stage`) і в кінці — підсумок.
Поля: `requestId`, `stage`, `status`, `code`, `durationMs`, `severity`, за потреби `upstreamStatus`, `upstreamReason`,
`upstreamMessage` (повідомлення Gemini після `sanitizeProviderMessage`), `upstreamFields` (назви відхилених полів),
`timeout`, `photos`, `bytes`, `mimeTypes`, `photoBytes`, `attempt`, `fallback`, `items`, `issues`, `model`.
Ніколи: фото, base64, токени, ключі, uid, email, назви продуктів, текст чека, повний вміст запиту.

## 7. Сумісність із Google AI Studio Starter Tier

- Окремих секретів, IAM чи нових сервісів не потрібно: використовуються ті самі `GEMINI_API_KEY`, `GEMINI_MODEL`,
  `ASSISTANT_*` і Firestore-квота.
- Кожне розпізнавання чека — один запит до Gemini в межах тієї самої денної квоти (за замовчуванням 5 на
  користувача, 50 на сервіс).
- Нових залежностей не потрібно.
