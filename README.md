# Epizen Clipper

A fast, dark Liquid Glass web clipper built for [Epizen](https://github.com/botsiti/epiZen).

Epizen Clipper opens directly onto a live visual preview of the page you are reading, adapts to articles, videos, books, films, albums, podcasts, code repositories, and on-page highlights, and sends captures straight into Epizen through its native `epizen://capture` deep link.

## Why It Exists

Most browser clippers inject background scripts into every tab, bundle heavy editors and syntax highlighters, and ask for broad `<all_urls>` permissions. Epizen Clipper takes the opposite approach:

- **Zero always-on content scripts.** Page extraction and the on-page highlighter inject only when you click the toolbar icon or press a shortcut (`activeTab` + `scripting`).
- **Tiny bundle, sub-30 ms cold open.** Built with Vite, TypeScript, Preact, and zero runtime dependencies in the extraction and Markdown engine.
- **Native Epizen companion aesthetic.** Shares Epizen’s exact dark matte charcoal palette (`#121416`), hairline borders, specular top rims, calm sage accent (`#8fbcaa`), and typography.
- **First-class Today workflow.** One keystroke (`Cmd+Shift+E` then `Cmd+Enter`) sends clean links, personal notes, tags, and highlights into Epizen Quick Entry for Today’s `### Captures` section.
- **Library-aware formatting.** Detects books, films, albums, podcasts, and YouTube videos via Schema.org JSON-LD, OpenGraph, and site rules, formatting standalone `.md` notes to match Epizen’s `Rating/` vault schemas.
- **Zero telemetry.** No analytics, no remote requests, no external fonts, no accounts. All settings and custom templates stay in local browser storage.

## Features

- **Smart page auto-detection:**
  - **YouTube & Vimeo:** Extracts title, channel, duration, clean canonical URL, `hqdefault.jpg` thumbnail, and an optional timestamped link at the current playback second.
  - **Articles, blogs & docs:** Cleans boilerplate and converts the main article body to readable Markdown with headings, fenced code blocks (preserving language tags), tables, blockquotes, lists, links, and images, plus author, published date, and reading time.
  - **Library media:** Recognizes Goodreads, IMDb, Letterboxd, Spotify, Apple Music, Discogs, Pocket Casts, and YouTube pages and populates Epizen Library properties (`Author`/`Director`/`Artist`/`Channel`, `Year`, `Genre`, `Rating`, date fields, and `addedAt`).
  - **GitHub repositories, issues & PRs:** Extracts owner/repo, language/stars metadata, description, and clean summary.
  - **On-page highlighter (`Alt+Shift+H`):** Shadow DOM overlay with zero page CSS leakage. Select passages, undo individual highlights, and clip them together with citations into Today’s Daily Note.
- **Epizen bridge with automatic length budgeting:** Validates every `epizen://capture` URL strictly against Epizen’s native parser (`url`, `title`, `text` whitelist; 24 KB total URL ceiling; 16 KB text ceiling; 512 B title ceiling). Long articles and full Library notes automatically copy the complete Markdown to the clipboard or download as `.md` without silently truncating.
- **Customizable templates:** Five built-in presets (`Daily Capture`, `Full Article Note`, `Video Note`, `Library Item`, `Highlights Only`) with `{{variable}}` interpolation and JSON import/export in the inline Settings drawer.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd+Shift+E` (`Ctrl+Shift+E`) | Open Epizen Clipper popup |
| `Alt+Shift+H` | Toggle on-page highlight mode |
| `Alt+Shift+E` | Quick-send current tab to Epizen Today |
| `Cmd+Enter` / `Enter` (in popup) | Send capture to Epizen |
| `1` / `2` / `3` (outside inputs) | Switch destination (`Today`, `Note`, `Library`) |
| `Esc` | Close settings/preview drawer or popup |

## Development

```bash
npm install
npm run dev          # Interactive popup preview with realistic fixtures
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint check
npm test             # Vitest unit & integration suite
npm run build        # Build Chrome, Firefox, and Safari MV3 bundles
```

Build outputs are written to:

- `dist/chrome/` — Chrome, Arc, Brave, Edge, Vivaldi
- `dist/firefox/` — Firefox (MV3 with `browser_specific_settings.gecko`)
- `dist/safari/` — Safari Web Extension bundle

## Installing Locally

### Chrome, Arc, Brave, Edge
1. Run `npm run build:chrome`.
2. Open `chrome://extensions` (or `brave://extensions`, `arc://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `dist/chrome`.

### Firefox
1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose `dist/firefox/manifest.json`.

### Safari (macOS)
1. Run `npm run build:safari`.
2. Convert to an Xcode Safari Web Extension wrapper:
   ```bash
   npm run safari:xcode
   ```
   (Runs `xcrun safari-web-extension-converter dist/safari --project-location xcode --app-name "Epizen Clipper" --bundle-identifier app.epizen.clipper --macos-only --no-open`.)
3. Open `xcode/Epizen Clipper/Epizen Clipper.xcodeproj` in Xcode, build & run, then enable **Epizen Clipper** in Safari → Settings → Extensions.

## How It Connects to Epizen

Epizen registers the `epizen://capture` URL handler on macOS (`src-tauri/src/quick_entry.rs`). When you clip a page:

1. **Today mode** builds a validated `epizen://capture?url=...&title=...&text=...` link and hands it to the OS without navigating away from your tab. Epizen opens Quick Entry pre-filled with your title, URL, personal note, highlights, and `#tags` so one `Cmd+Enter` appends to Today’s `### Captures` section.
2. **Note & Library modes** generate standalone Markdown files (complete with YAML frontmatter matching Epizen’s `Rating/{books,kino,music,podcasts,youtube}` schemas). You can **Copy & Open Epizen**, **Copy .md**, or **Save .md** directly into your vault.

See [docs/ADR-0001-architecture.md](docs/ADR-0001-architecture.md) for the full design rationale.
