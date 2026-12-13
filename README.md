# R3 Store

Каталог приложений R3G1ST: https://r3g1st.github.io/apps/

Сайт сам собирает список приложений из **публичных релизов GitHub**. Достаточно
выпустить релиз с файлами — карточка появится в каталоге в течение часа (или сразу
после ручного запуска workflow).

## Как это работает

```
GitHub Releases ──► scripts/sync.mjs ──► public/data/apps.json ──► Vite build ──► Pages
```

- `scripts/sync.mjs` обходит публичные репозитории `R3G1ST`, берёт последний релиз
  и раскладывает файлы по платформам.
- Для каждой карточки генерируется OG-картинка 1200×630 (`scripts/og.mjs`) — превью
  для Telegram, Discord и других мессенджеров.
- `scripts/postbuild.mjs` собирает статические страницы `/app/<slug>/` с
  персональными `og:title`, `og:description`, `og:image` и canonical-ссылкой.
- На странице Android TV показывается QR-код на APK.
- Каталог пересобирается по расписанию (раз в час), по пушу в `main` и вручную
  через **Actions → Store → Run workflow**.
- Приватные репозитории, форки и архивы пропускаются.
- Сайт статический, данные и картинки скачиваются один раз при сборке.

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
контрольные суммы из них подхватываются автоматически.

## `store.json`

Необязательный файл в корне репозитория. Позволяет задать красивое название,
описание, иконку и скриншоты, не меняя код сайта.

```json
{
  "name": "Vela",
  "tagline": "Remote Play для PlayStation 5/4 — современный интерфейс для macOS",
  "description": "Полное описание приложения в markdown.",
  "category": "media",
  "icon": "assets/icon.png",
  "screenshots": ["docs/screen-1.png", "docs/screen-2.png"],
  "homepage": "https://example.com",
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
- `icon`: путь в репозитории или полный URL.
- `screenshots`: массив путей или URL.
- `platform` / `platforms`: подсказки для архивов, которые нельзя однозначно
  разложить по расширению (`platforms` — платформа → подстроки имени файла).
- `installNotes`: переопределяет стандартную инструкцию для платформы.

Если `store.json` нет, название и описание берутся из репозитория, а для части
старых проектов используются значения из `catalog.overrides.json`.

## Локальная разработка

```bash
export PATH="$HOME/.local/node/bin:$PATH"   # Node 20.19+ / 22.12+
npm install
npm run sync          # нужен gh auth token или GITHUB_TOKEN
npm run dev           # http://localhost:5173/apps/
```

Сборка:

```bash
npm run build
npm run preview
```

`public/data` не коммитится: каталог всегда генерируется заново.

Если сайт переезжает на другой домен, задай `SITE_URL` при сборке — он попадёт в
canonical и в `og:image`:

```bash
SITE_URL="https://example.com/apps" npm run build
```

## Структура

```
scripts/sync.mjs      сборка каталога из GitHub API
catalog.overrides.json  ручные названия/описания для старых проектов
src/components/       интерфейс (каталог, карточка, страница приложения)
src/lib/              i18n, платформы, форматирование, markdown
.github/workflows/    сборка и деплой на GitHub Pages
```
