# Збірка «Смакоти» в Google AI Studio Starter Tier

## Діагноз

У перевіреному `main` (`c52a3ca`) кореневий `package.json` містить `"build": "vite build"`. `bun.lock` завантажується з GitHub. Хеш завантаженого файла збігся з Git-об’єктом, а чисте встановлення через `bun install --frozen-lockfile --production` і збірка пройшли.

Точний рядок `error: Script not found "build"` відтворився, коли Bun запустили в директорії з іншим `package.json`, у якому немає `scripts.build`. Це збій пошуку скрипту до запуску Vite. Повідомлення `Failed to download file` підтверджує спостережений збій завантаження файла в редакторі AI Studio, але склад і робочу директорію переданого на публікацію архіву ще потрібно перевірити. Повний лог керованої збірки недоступний, тому точну причину цього збою в AI Studio не встановлено.

PR №51 змінював помічника та його тести. `package.json`, `bun.lock`, `metadata.json`, `vite.config.ts` і `server/index.ts` не змінювалися між PR №50 і №51. `metadata.json` описує застосунок і дозвіл на серверний Gemini. Команди збірки та запуску задає `package.json`. [Історія змін після PR №50](https://github.com/irnnnnn/it-step-project/compare/8f8f7b6...c52a3ca)

## Що виправлено в репозиторії

| Файл | Підтверджена проблема та виправлення |
| --- | --- |
| `package.json` | Чисте встановлення npm без npm lock-файла повертало `ERESOLVE`: пряма залежність `esbuild@^0.25.0` суперечила вимогам Vite до опційного peer dependency. У репозиторії прямих викликів `esbuild` немає. Зайву залежність прибрано, а підтримувані Node.js 22 і 24 та перевірену версію Bun 1.4.5 зазначено в `engines`. |
| `bun.lock` | Оновлено після видалення зайвої залежності. `tsx` зберігає потрібний `esbuild` 0.28.2. |
| `vite.config.ts` | Запуск Vite з абсолютним шляхом до конфіга з іншого каталогу не знаходив `index.html`. Vite тепер бере корінь застосунку з розташування конфіга. |
| `server/index.ts` | Прямий запуск з іншої директорії не розпізнавав імпорти `@/src` і шукав `dist` відносно робочого каталогу. Сервер бере `tsconfig.json` і типовий `dist` із кореня застосунку. За відсутності `dist/index.html` сервер завершує запуск із повідомленням про відсутню збірку. |

Bun залишився менеджером пакетів. Google документує підтримку `bun.lock` у Node.js buildpack, його пріоритет перед `package-lock.json` і налаштування версії через `engines.bun`. Заміна lock-файла не усуває помилку пошуку скрипту в іншому `package.json`. Документація Starter Tier не вказує точних версій інструментів конкретної керованої збірки. [Node.js buildpack від Google](https://docs.cloud.google.com/docs/buildpacks/nodejs#supported-package-managers) · [Публікація в AI Studio](https://ai.google.dev/gemini-api/docs/aistudio-deploying)

## Результати перевірок

- На чистій копії з Bun 1.4.5 встановлено лише production-залежності за `bun.lock`. Vite 8.3.8 зібрав застосунок під Node.js 24.22.3 і Node.js 22.13.0. Хеш lock-файла після встановлення збігся з початковим.
- Окрема чиста копія пройшла встановлення через npm 11.19.1 без генерації `package-lock.json`, збірку з Vite 8.4.2 і запуск під Node.js 24.22.3. Без `bun.lock` у тестовій копії з уже встановленими залежностями Bun також знайшов і виконав `build`. Це окрема перевірка пошуку скрипту.
- Сервер запущено через `bun run start` і `npm run start`, а також під Node.js 22.13.0 з іншої директорії. `GET /recipes` повернув HTML з кодом 200. У тесті з вимкненим помічником `POST /api/assistant` повернув JSON з кодом 503. Запуск без зібраного `index.html` завершився повідомленням про відсутню збірку.
- Пройшли TypeScript, аудит даних і 201 автоматизований тест. Доступ до builder та публікацію в AI Studio під час цих перевірок не виконано.

## Як повторити публікацію в AI Studio

1. Після погодження й злиття PR відкрий **Settings → GitHub** у наявному застосунку «Смакота». Підтягни оновлений `main` із `irnnnnn/it-step-project`. Якщо синхронізація має конфлікти, звір версії файлів із погодженим комітом. [Синхронізація GitHub у Build mode](https://ai.google.dev/gemini-api/docs/aistudio-build-mode#github-integration)
2. У дереві **Code** перевір, що `package.json`, `bun.lock`, `index.html`, `vite.config.ts` і `server/` є на одному рівні. У `package.json` звір `scripts.build = "vite build"`, `scripts.start` і `engines.bun = "1.4.5"`. Якщо `bun.lock` знову показує `Failed to download file`, перевір наявність кореневих файлів у ZIP, експортованому з AI Studio, і порівняй його з тим самим GitHub-комітом. Якщо експорт неповний, повтори **Pull** для наявного застосунку. **Add files → Import from GitHub** можна використати для окремої неопублікованої перевірки імпорту того самого репозиторію. [Експорт та імпорт у Build mode](https://ai.google.dev/gemini-api/docs/aistudio-build-mode)
3. За наявності термінала в редакторі виконай команди з кореня експортованого або синхронізованого застосунку.

   ```sh
   pwd
   node -p 'require("./package.json").scripts.build'
   node --version
   bun --version
   bun install --frozen-lockfile --production
   bun run build
   ```

   Перевір, що результат другого рядка — `vite build`, а збірка створила `dist/index.html`. Під час запуску потрібні кореневий `tsconfig.json`, `server/`, залежності та `dist/`. Сервер слухає порт `PORT`, який передає Cloud Run.
4. Коли кореневі файли збігаються, повтори **Publish** для наявного застосунку в Starter Tier. Після успіху перевір, що `/recipes` відкривається на опублікованій адресі. Якщо повідомлення повториться, збережи повний лог від початку збірки, версії Node.js і Bun за наявності в логу, ідентифікатор збірки й підтвердження, чи містить ZIP правильний `package.json` і `bun.lock`. Це дозволить відрізнити неповний імпорт від помилкової робочої директорії. Оновлення Secrets, Firebase, IAM або тарифу для цього PR не потрібне.
