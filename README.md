# R3 Store

Каталог приложений R3G1ST: https://r3g1st.github.io/apps/

Сайт сам собирает приложения из **публичных релизов GitHub**. Достаточно выпустить
релиз с файлами — карточка появится в каталоге в течение часа (или сразу после
ручного запуска workflow).

## Возможности

- Каталог с поиском (`⌘K` / `/`), фильтрами по платформе и категории, сортировкой.
- Состояние фильтров хранится в URL — ссылкой можно поделиться.
- Избранное (localStorage) и фильтр «Избранное».
- Бейджи «Новое» и «Бета», история версий с переходом к релизу.
- Выбор файла по архитектуре (`Apple Silicon`, `Intel`, `ARM64`, `x64`, `Universal`).
- Скриншоты с лайтбоксом, копирование SHA256, кнопка «Поделиться».
- QR-код на APK для установки на Android TV.
- RU / EN, тёмная и светлая темы, PWA (устанавливается на телефон, офлайн-оболочка).
- Персональные OG-картинки 1200×630 для Telegram/Discord.
- RSS-ленты, Sparkle appcast, `latest.json` и SVG-бейджи версий.

## Как это работает

```
GitHub Releases ──► scripts/sync.mjs ──► public/data/* ──► Vite build ──► Pages
```

`scripts/sync.mjs` обходит публичные репозитории `R3G1ST`, берёт последний релиз,
раскладывает файлы по платформам и генерирует:

| Что | Куда |
|---|---|
| каталог | `data/apps.json` |
| иконки и скриншоты | `data/icons/*.webp`, `data/screenshots/*.webp` |
| OG-картинки | `data/og/<slug>.png`, `data/og/store.png` |
| RSS | `data/feed.xml`, `data/feed/<slug>.xml` |
| Sparkle appcast | `data/appcast/<slug>.xml` |
| обновления для Windows | `data/latest/<slug>.json` |
| бейджи версий | `data/badges/<slug>.svg` |

`scripts/postbuild.mjs` собирает статические страницы `/app/<slug>/` с
персональными `og:title`, `og:description`, `og:image`, canonical, RSS-ссылкой и
JSON-LD `SoftwareApplication`, генерирует PWA-иконки и `404.html`.

Каталог проверяется каждые 5 минут (полная сборка запускается только при
изменениях), а также по пушу в `main`, вручную через
**Actions → Store → Run workflow** и по `repository_dispatch` с типом `app-release`.

- Приватные репозитории, форки и архивы пропускаются.
- Если GitHub API недоступен, деплоится последний удачный каталог из кэша.
- Если данные не изменились (плановый запуск), деплой пропускается.
- После деплоя выполняется smoke-тест, раз в неделю проверяются ссылки на ассеты.

## Платформы

Определяются по расширению файла:

| Платформа | Расширения |
|---|---|
| macOS | `.dmg`, `.pkg`, `.zip` с `mac` в имени |
| Windows | `.exe`, `.msi`, `.zip` с `win` в имени |
| Linux | `.deb`, `.rpm`, `.AppImage`, `.zip` с `linux` в имени |
| Android TV | `.apk`, если в topics репозитория есть `android-tv` / `google-tv` |
| Android | остальные `.apk` |
| iOS | `.ipa` |

Архивы без платформы в имени игнорируются. Служебные файлы (`SHA256SUMS`,
`checksums.txt`, `*.sig`, `install.sh`) не показываются как загрузки, но
контрольные суммы из них подхватываются автоматически. Архитектура (`arm64`,
`x64`, `universal`, `x86`) определяется по имени файла и показывается в списке.

## `store.json`

Необязательный файл в корне репозитория. Позволяет задать название, описание,
иконку, скриншоты и прочие детали, не меняя код сайта.

```json
{
  "name": "Vela",
  "tagline": "Remote Play для PlayStation 5/4 — современный интерфейс для macOS",
  "description": "Полное описание приложения.",
  "category": "media",
  "icon": "assets/icon.png",
  "screenshots": ["docs/screen-1.png", "docs/screen-2.png"],
  "homepage": "https://example.com",
  "version": "1.5.4",
  "hidden": false,
  "platform": "macos",
  "platforms": {
    "windows": ["win64", "setup"],
    "linux": ["debian", "appimage"]
  },
  "installNotes": {
    "macos": "Своя инструкция по установке для macOS."
  }
}
```

Все поля необязательны.

- `category`: `media`, `security`, `tools`, `utilities`, `productivity`,
  `communication`, `streaming`, `apps`.
- `icon`: путь в репозитории или полный URL. Поддерживаются PNG, SVG, WebP и ICO.
- `screenshots`: массив путей или URL. При сборке ресайзятся до 1600 px и
  конвертируются в WebP.
- `version`: переопределяет версию из тега (например, если тег технический).
- `hidden: true` — убрать приложение из каталога, не удаляя релиз.
- `platform` / `platforms`: подсказки для архивов, которые нельзя однозначно
  разложить по расширению (`platforms` — платформа → подстроки имени файла).
- `installNotes`: переопределяет стандартную инструкцию для платформы.

Если `store.json` нет, название и описание берутся из репозитория, а для части
старых проектов используются значения из `catalog.overrides.json` (там же можно
скрыть приложение через `"hidden": true`).

## Полезные ссылки

- Бейдж версии для README:
  `![version](https://r3g1st.github.io/apps/data/badges/vela.svg)`
- RSS: `https://r3g1st.github.io/apps/data/feed.xml`
- RSS приложения: `…/data/feed/<slug>.xml`
- Sparkle appcast: `…/data/appcast/<slug>.xml`
- Windows-обновления: `…/data/latest/<slug>.json`

### Мгновенное обновление после релиза

Каталог и так опрашивает релизы каждые 5 минут: при отсутствии изменений полная
сборка не запускается, поэтому это почти бесплатно. Но если нужно обновление за
секунды, репозиторий приложения может сам дёрнуть сборку.

1. Создай fine-grained PAT: доступ только к `R3G1ST/apps`, право
   **Contents: read and write**.
2. Добавь его секретом `STORE_TOKEN` в репозиторий приложения
   (Settings → Secrets and variables → Actions).
3. Скопируй `examples/notify-store.yml` в
   `.github/workflows/notify-store.yml` этого репозитория.

Без секрета workflow молча пропускается, поэтому его можно добавлять заранее.

Ручной вызов из терминала:

```bash
curl -X POST \
  -H "Authorization: Bearer $STORE_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/R3G1ST/apps/dispatches \
  -d '{"event_type":"app-release"}'
```

## Локальная разработка

```bash
export PATH="$HOME/.local/node/bin:$PATH"   # Node 20.19+ / 22.12+
npm install
npm run sync          # нужен gh auth token или GITHUB_TOKEN
npm run dev           # http://localhost:5173/apps/
```

Сборка и проверки:

```bash
npm run build         # tsc + vite + статические страницы
npm run preview
npm run smoke         # проверка задеплоенного сайта
npm run check-links   # HEAD по всем файлам релизов
```

`public/data` не коммитится: каталог всегда генерируется заново.

Если сайт переезжает на другой домен, задай `SITE_URL` при сборке — он попадёт в
canonical, OG-теги, RSS и appcast:

```bash
SITE_URL="https://example.com/apps" npm run build
```

## Структура

```
scripts/sync.mjs        сборка каталога, иконок и скриншотов
scripts/og.mjs          OG-картинки 1200×630
scripts/artifacts.mjs   RSS, appcast, latest.json, бейджи
scripts/postbuild.mjs   статические страницы, JSON-LD, PWA-иконки, 404
scripts/smoke.mjs       проверка задеплоенного сайта
scripts/check-links.mjs проверка ссылок на релизные файлы
catalog.overrides.json  ручные названия/описания для старых проектов
src/components/         интерфейс (каталог, карточка, страница приложения)
src/lib/                i18n, платформы, форматирование, избранное, markdown
.github/workflows/      сборка, деплой, еженедельная проверка ссылок
```
