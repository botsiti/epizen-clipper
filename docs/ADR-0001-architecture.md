# ADR-0001: Epizen Clipper Architecture

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

We need a browser extension ("Epizen Clipper") that captures web pages, videos, Library items (books, films, albums, podcasts), and on-page highlights into Epizen with minimal friction, sub-50 ms popup open latency, and a visual identity matching Epizen’s dark Liquid Glass design language.

Inspection of `botsiti/epiZen` (`origin/main`) establishes three concrete integration facts:

1. **Native deep link (`epizen://capture`):** Implemented in `src-tauri/src/quick_entry.rs` (`parse_capture_deep_link`). It enforces a strict security boundary:
   - Total raw URL length `<= 24,576` bytes (`24 * 1024`), zero control characters.
   - Strict query key whitelist: only `url`, `title`, `text` (any unknown or local-file parameter such as `file`, `path`, `vault`, or `command` is rejected).
   - `url`: valid `http://` or `https://`, `<= 4,096` bytes, no embedded credentials, non-empty host.
   - `title`: `<= 512` UTF-8 bytes.
   - `text`: `<= 16,384` UTF-8 bytes (`16 * 1024`).
   - At least one of `url` or `text` must be present.
   - All deep links are enqueued durably as a `PendingInboxBatch` and opened inside Quick Entry (`capture.html`) for explicit review before writing to `### Captures` via `appendCaptureToNote` (`src/lib/capture.ts`).
2. **Local Unix sockets (`control.sock` / `agent.sock`):** Implemented in `src-tauri/src/local_socket.rs` as session-scoped Unix domain sockets. Browser extensions cannot open Unix sockets directly without installing a native messaging host binary and per-browser registration manifests.
3. **Library Markdown schemas:** Defined in `src/lib/library.ts` under `Rating/{music,kino,books,podcasts,youtube}` with exact property casing and ordering (including legacy vault spellings such as `Finshed` and `Genre_book` for books, `listened`/`favorite tracks` for albums, and `addedAt` ISO timestamps).

## Decisions

### 1. Manifest V3 + Vite + TypeScript + Preact
- **Preact (~4 KB)** gives declarative component structure and instant popup hydration without React’s heavier runtime.
- **Zero third-party dependencies in `src/core/`**: URL normalization, Schema.org JSON-LD / OpenGraph parsing, site-specific detectors, lightweight article reader scoring, HTML-to-Markdown conversion, template rendering, and `epizen://capture` serialization are pure TypeScript modules with full Vitest coverage.
- **No permanent content scripts (`content_scripts` omitted from manifests):** Extraction (`content/extractPage.js`) and the Shadow DOM highlighter (`content/highlighter.js`) are injected on demand via `chrome.scripting.executeScript` using `activeTab`. Browsing performance on unclipped pages is strictly zero-overhead, and users never see a scary "Read and change all your data on all websites" permission prompt.

### 2. Delivery Bridge: `epizen://capture` + Automatic Overflow & File Handoff
- **Primary transport:** `epizen://capture?url=...&title=...&text=...`, launched via `chrome.tabs.update(tabId, { url })` (which hands off to macOS LaunchServices without replacing the loaded tab or opening an orphan tab, with safe fallbacks where needed).
- **Zero-host-setup universality:** Works identically across Chrome, Arc, Brave, Edge, Firefox, and Safari on macOS without a Native Messaging helper.
- **Payload budgeting & overflow protection:** `src/core/epizenBridge.ts` measures exact UTF-8 byte lengths of `url`, `title`, `text`, and the fully percent-encoded `epizen://capture?...` URI before dispatch.
  - If a Today capture fits inside all Epizen ceilings, it dispatches directly.
  - If a capture exceeds the 16 KB `text` or 24 KB total URL ceiling (or when clipping a full-article `Note` or standalone `Library` file with YAML frontmatter), the bridge copies the complete Markdown to the clipboard and builds a concise, within-budget `epizen://capture` summary link (plus offers 1-click **Copy .md** and **Save .md** download).
- **Capture prose cleanliness:** Because Epizen’s `formatCaptureEntry` sanitizes raw Markdown headings/lists inside `### Captures` bullets, Today captures format highlights and notes as clean, unescaped prose lines with inline `#tags`, whereas Note and Library exports emit full structured Markdown with YAML frontmatter.

### 3. On-Page Highlighter Isolation
- The highlighter mounts its floating control bar inside a **closed-style isolated Shadow DOM host** (`#epizen-clipper-host`) with scoped custom highlight styles injected only while active.
- Highlight state (`src/content/highlighterCore.ts`) is pure and persisted per canonical page URL in `chrome.storage.local`, updating the toolbar badge count immediately.

### 4. Cross-Browser Packaging
- Shared manifest base (`src/manifests/base.json`) merged at build time with browser overrides:
  - `chrome.json`: MV3 `service_worker` (Chrome, Arc, Brave, Edge).
  - `firefox.json`: MV3 `background.scripts` + `browser_specific_settings.gecko` (`strict_min_version: 113.0`, zero data collection declaration).
  - `safari.json`: MV3 `service_worker` ready for `xcrun safari-web-extension-converter` (`scripts/safari-convert.sh`).

### 5. Zero Telemetry & Local-First Privacy
- No outbound network calls, no analytics, no remote fonts (uses system SF Pro / New York / SF Mono stacks matching `DESIGN.md`), and strict sanitization of all extracted URLs (`http:` / `https:` only, stripping credentials and common tracking parameters).

## Optional Future Epizen Desktop Enhancement

Today’s integration works cleanly with zero changes to `botsiti/epiZen`. In a future Epizen release, adding an optional `epizen://clip` route (or accepting a `mode=note|library` hint paired with explicit clipboard read confirmation inside Quick Entry) would allow Epizen desktop to preview and save full-length Markdown articles and `Rating/` Library notes directly into the vault in one step without needing `.md` file download or manual paste.

## Consequences

- **Positive:** Sub-30 ms popup open, tiny bundle footprint, zero background tab cost, no `<all_urls>` warning, strict compatibility with `botsiti/epiZen`’s security validation, and deterministic unit test coverage across every module.
- **Trade-offs:** Without permanent content scripts, previously saved highlights on a URL are restored onto the page when the user opens the clipper or toggles highlight mode (rather than automatically mutating every page on load). This is an intentional privacy and performance choice.
