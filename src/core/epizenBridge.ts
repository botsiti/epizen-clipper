import { suggestLibraryFolder } from "./libraryFormatter";
import { buildTemplateContext, findTemplateById, renderTemplate } from "./templates";
import type {
  ClipDraft,
  ClipTemplate,
  EpizenDeepLinkPlan,
  ExtractedPage,
  LibraryMediaKind
} from "./types";
import {
  hasControlCharacters,
  sanitizeExternalUrlForClip,
  utf8ByteLength,
  validateExternalUrl
} from "./url";

/**
 * Exact byte limits enforced by botsiti/epiZen `parse_capture_deep_link`
 * in src-tauri/src/quick_entry.rs (origin/main).
 */
export const EPIZEN_MAX_TOTAL_URL_BYTES = 24 * 1024;
export const EPIZEN_MAX_TEXT_BYTES = 16 * 1024;
export const EPIZEN_MAX_TITLE_BYTES = 512;
export const EPIZEN_MAX_EXTERNAL_URL_BYTES = 4096;

/**
 * Exact byte limits enforced by botsiti/epiZen `parse_clip_deep_link`
 * in src-tauri/src/clip.rs (PR #83 / ADR-0010).
 */
export const EPIZEN_CLIP_MAX_URI_BYTES = 64 * 1024;
export const EPIZEN_CLIP_MAX_INLINE_BYTES = 24 * 1024;
export const EPIZEN_CLIP_MAX_CONTENT_BYTES = 512 * 1024;
export const EPIZEN_CLIP_MAX_TITLE_BYTES = 200;
export const EPIZEN_CLIP_MAX_FOLDER_BYTES = 240;
export const EPIZEN_CLIP_MAX_FOLDER_DEPTH = 8;

const ALLOWED_CAPTURE_PARAMS = new Set(["url", "title", "text"]);
const FORBIDDEN_PARAMS = new Set(["file", "files", "path", "attachment", "command", "vault"]);

const ALLOWED_CLIP_PARAMS = new Set([
  "kind",
  "title",
  "media",
  "folder",
  "source",
  "content",
  "url",
  "open"
]);

/** Canonical `media` query values matching Epizen's `Rating/<media>` folder mapping. */
export const CLIP_MEDIA_QUERY_VALUE: Record<LibraryMediaKind, string> = {
  book: "books",
  film: "kino",
  album: "music",
  podcast: "podcasts",
  video: "youtube"
};

const CLIP_MEDIA_ALIASES: Record<string, LibraryMediaKind> = {
  book: "book",
  books: "book",
  film: "film",
  films: "film",
  kino: "film",
  album: "album",
  albums: "album",
  music: "album",
  podcast: "podcast",
  podcasts: "podcast",
  video: "video",
  videos: "video",
  youtube: "video"
};

const WINDOWS_RESERVED_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const FORBIDDEN_PATH_CHAR_RE = /[\\/:*?"<>|#^[\]]/;

export type ClipRouteKind = "note" | "library";
export type ClipRouteSource = "inline" | "clipboard";

export interface ParsedEpizenCaptureLink {
  url?: string;
  title?: string;
  text?: string;
}

export interface ParsedEpizenClipLink {
  kind: ClipRouteKind;
  title: string;
  media?: LibraryMediaKind;
  folder?: string;
  source: ClipRouteSource;
  content?: string;
  url?: string;
  open: boolean;
}

export interface BuildCaptureUrlInput {
  url?: string;
  title?: string;
  text?: string;
}

export interface BuildCaptureUrlResult {
  deepLinkUrl: string;
  truncatedTitle: boolean;
  truncatedText: boolean;
  bytes: {
    urlParam: number;
    titleParam: number;
    textParam: number;
    totalDeepLink: number;
  };
}

export interface BuildClipUriInput {
  kind: ClipRouteKind;
  title: string;
  content: string;
  media?: LibraryMediaKind;
  folder?: string;
  url?: string;
  open?: boolean;
}

export interface BuildClipUriResult {
  mode: "inline" | "clipboard" | "download-only";
  deepLinkUrl: string;
  normalizedContent: string;
  sanitizedTitle: string;
  sanitizedFolder?: string;
  truncatedTitle: boolean;
  overflowReason?: string;
  bytes: {
    urlParam: number;
    titleParam: number;
    contentBytes: number;
    totalDeepLink: number;
  };
}

function isWindowsReservedName(stem: string): boolean {
  const base = stem.split(".")[0] ?? stem;
  return WINDOWS_RESERVED_RE.test(base);
}

function hasDisallowedContentControl(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0) return true;
    if ((code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

function stripAllControlChars(value: string, replacement = ""): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      out += replacement;
    } else {
      out += value[i];
    }
  }
  return out;
}

function stripDisallowedContentControls(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const bad =
      code === 0 ||
      (code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      (code >= 0x7f && code <= 0x9f);
    if (!bad) out += value[i];
  }
  return out;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
}

/**
 * Truncates a string to fit strictly within `maxBytes` UTF-8 bytes without splitting
 * multi-byte Unicode characters or surrogate pairs.
 */
export function truncateUtf8ToBytes(value: string, maxBytes: number, suffix = ""): string {
  if (maxBytes <= 0) return "";
  if (utf8ByteLength(value) <= maxBytes) return value;

  const suffixBytes = utf8ByteLength(suffix);
  const budget = Math.max(0, maxBytes - suffixBytes);
  let out = "";
  let used = 0;

  for (const ch of value) {
    const chBytes = utf8ByteLength(ch);
    if (used + chBytes > budget) break;
    out += ch;
    used += chBytes;
  }

  return `${out.trimEnd()}${suffix}`;
}

/**
 * Sanitizes an optional relative vault folder for `epizen://clip?kind=note`.
 * Removes traversal (`..`), leading/trailing slashes, backslashes, hidden dot-segments,
 * forbidden characters, reserved names, and enforces the 8-segment / 240-byte limits.
 */
export function sanitizeClipFolder(raw: string | undefined): string {
  if (!raw) return "";
  const cleaned = stripAllControlChars(raw)
    .replace(/\\/g, "/")
    .trim();
  if (!cleaned) return "";

  const safeSegments: string[] = [];
  for (const rawSeg of cleaned.split("/")) {
    const seg = rawSeg.trim().replace(/\.+$/, "").trim();
    if (!seg || seg === "." || seg === ".." || seg.startsWith(".")) continue;
    const stripped = seg.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().replace(/\.+$/, "").trim();
    if (!stripped || stripped.startsWith(".") || isWindowsReservedName(stripped)) continue;
    safeSegments.push(stripped);
    if (safeSegments.length >= EPIZEN_CLIP_MAX_FOLDER_DEPTH) break;
  }

  while (safeSegments.length > 0 && utf8ByteLength(safeSegments.join("/")) > EPIZEN_CLIP_MAX_FOLDER_BYTES) {
    safeSegments.pop();
  }

  return safeSegments.join("/");
}

/** Strict folder verifier mirroring `validate_clip_folder` in `botsiti/epiZen/src-tauri/src/clip.rs`. */
export function validateClipFolderStrict(raw: string): string {
  if (!raw) throw new Error("Clip folder cannot be empty.");
  if (utf8ByteLength(raw) > EPIZEN_CLIP_MAX_FOLDER_BYTES) {
    throw new Error("Clip folder path exceeds 240 bytes.");
  }
  if (hasControlCharacters(raw)) {
    throw new Error("Clip folder contains invalid control characters.");
  }
  if (raw.startsWith("/") || raw.endsWith("/") || raw.includes("\\") || raw.includes(":")) {
    throw new Error("Clip folder must be a relative vault path without leading slashes or backslashes.");
  }
  const segments = raw.split("/");
  if (segments.length > EPIZEN_CLIP_MAX_FOLDER_DEPTH) {
    throw new Error("Clip folder nesting depth exceeds the 8-level limit.");
  }
  for (const seg of segments) {
    if (!seg) throw new Error("Clip folder contains an empty path segment.");
    if (seg === "." || seg === ".." || seg.startsWith(".")) {
      throw new Error("Clip folder cannot contain dot-segments or hidden folders.");
    }
    if (seg !== seg.trim() || seg.endsWith(".")) {
      throw new Error("Clip folder segments cannot start or end with spaces or trailing dots.");
    }
    if (FORBIDDEN_PATH_CHAR_RE.test(seg)) {
      throw new Error("Clip folder contains forbidden path characters.");
    }
    if (isWindowsReservedName(seg)) {
      throw new Error("Clip folder uses a reserved system name.");
    }
  }
  return segments.join("/");
}

/**
 * Ensures a title fits Epizen's `<= 200` UTF-8 byte cap and produces a valid non-reserved filename stem.
 */
function prepareClipTitle(rawTitle: string): { title: string; truncated: boolean } {
  const noControls = stripAllControlChars(rawTitle, " ").replace(/\s+/g, " ").trim();
  const base = noControls || "Epizen Clip";
  const clamped = truncateUtf8ToBytes(base, EPIZEN_CLIP_MAX_TITLE_BYTES, "");
  const truncated = clamped !== base;

  // Verify the sanitized stem matches Rust's sanitize_clip_title non-empty & non-reserved check.
  const withoutExt = clamped.length > 3 && clamped.toLowerCase().endsWith(".md") ? clamped.slice(0, -3) : clamped;
  const stem = withoutExt
    .replace(/[\\/:*?"<>|#^[\]\s]+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .trim()
    .replace(/\.+$/, "")
    .trim();

  if (!stem || stem === "." || stem === ".." || isWindowsReservedName(stem)) {
    return { title: "Epizen Clip", truncated };
  }
  return { title: clamped, truncated };
}

/**
 * Normalizes clip Markdown matching Rust `normalize_clip_content` (`\n` endings + trailing `\n`).
 */
export function normalizeClipMarkdown(raw: string): string {
  const clean = stripDisallowedContentControls(raw).replace(/\r\n?/g, "\n");
  if (!clean.trim()) return "";
  return clean.endsWith("\n") ? clean : `${clean}\n`;
}

/**
 * Client-side verifier mirroring botsiti/epiZen `parse_capture_deep_link` (src-tauri/src/quick_entry.rs).
 */
export function parseEpizenCaptureUrl(rawUrl: string): ParsedEpizenCaptureLink {
  const trimmed = rawUrl.trim();
  if (!trimmed || utf8ByteLength(trimmed) > EPIZEN_MAX_TOTAL_URL_BYTES || hasControlCharacters(trimmed)) {
    throw new Error("Capture link is empty or exceeds size limits.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Malformed capture URL.");
  }

  if (parsed.protocol !== "epizen:" || parsed.hostname !== "capture") {
    throw new Error("Only epizen://capture links are accepted here.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Capture links may not carry credentials.");
  }

  let url: string | undefined;
  let title: string | undefined;
  let text: string | undefined;

  for (const [key, value] of parsed.searchParams.entries()) {
    if (FORBIDDEN_PARAMS.has(key)) {
      throw new Error(`Capture links cannot pass local parameter "${key}".`);
    }
    if (!ALLOWED_CAPTURE_PARAMS.has(key)) {
      throw new Error(`Unsupported capture parameter "${key}".`);
    }
    const clean = value.trim();
    if (!clean) continue;

    if (key === "url") {
      const valid = validateExternalUrl(clean);
      if (!valid) {
        throw new Error("Only valid http or https links without credentials can be captured.");
      }
      url = valid;
    } else if (key === "title") {
      if (utf8ByteLength(clean) > EPIZEN_MAX_TITLE_BYTES) {
        throw new Error("Capture link title is too long.");
      }
      title = clean;
    } else if (key === "text") {
      if (utf8ByteLength(clean) > EPIZEN_MAX_TEXT_BYTES) {
        throw new Error("Capture link text exceeds the 16 KB limit.");
      }
      text = clean;
    }
  }

  if (!url && !text) {
    throw new Error("Capture link must include text or a valid http(s) url.");
  }

  return { url, title, text };
}

/**
 * Client-side verifier mirroring botsiti/epiZen `parse_clip_deep_link` (src-tauri/src/clip.rs, PR #83).
 */
export function parseEpizenClipUrl(rawUrl: string): ParsedEpizenClipLink {
  const trimmed = rawUrl.trim();
  if (!trimmed || utf8ByteLength(trimmed) > EPIZEN_CLIP_MAX_URI_BYTES || hasControlCharacters(trimmed)) {
    throw new Error("Clip link is empty, contains control characters, or exceeds the 64 KB URI limit.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Malformed clip URL.");
  }

  if (parsed.protocol !== "epizen:" || parsed.hostname !== "clip") {
    throw new Error("Only epizen://clip links are accepted here.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Clip links may not carry credentials.");
  }
  if (parsed.port) {
    throw new Error("Clip links may not specify a port.");
  }
  if (parsed.pathname && parsed.pathname !== "/") {
    throw new Error("Clip links may not include a URL path.");
  }
  if (parsed.hash) {
    throw new Error("Clip links may not include a URL fragment.");
  }

  const seen = new Set<string>();
  let kind: ClipRouteKind | undefined;
  let media: LibraryMediaKind | undefined;
  let folder: string | undefined;
  let title: string | undefined;
  let source: ClipRouteSource | undefined;
  let content: string | undefined;
  let url: string | undefined;
  let open: boolean | undefined;

  for (const [key, value] of parsed.searchParams.entries()) {
    if (seen.has(key)) {
      throw new Error(`Duplicate clip parameter "${key}".`);
    }
    seen.add(key);

    if (FORBIDDEN_PARAMS.has(key)) {
      throw new Error(`Clip links cannot pass local parameter "${key}".`);
    }
    if (!ALLOWED_CLIP_PARAMS.has(key)) {
      throw new Error(`Unsupported clip parameter "${key}".`);
    }

    if (key === "kind") {
      const lower = value.trim().toLowerCase();
      if (lower !== "note" && lower !== "library") {
        throw new Error('Clip parameter "kind" must be "note" or "library".');
      }
      kind = lower;
    } else if (key === "media") {
      const lower = value.trim().toLowerCase();
      if (lower) {
        const mapped = CLIP_MEDIA_ALIASES[lower];
        if (!mapped) throw new Error(`Unsupported library media kind "${value}".`);
        media = mapped;
      }
    } else if (key === "folder") {
      if (value) {
        folder = validateClipFolderStrict(value);
      }
    } else if (key === "title") {
      if (hasControlCharacters(value)) {
        throw new Error("Clip title cannot contain line breaks or control characters.");
      }
      const clean = value.trim();
      if (!clean || utf8ByteLength(clean) > EPIZEN_CLIP_MAX_TITLE_BYTES) {
        throw new Error("Clip title is empty or exceeds the 200-byte limit.");
      }
      title = clean;
    } else if (key === "source") {
      const lower = value.trim().toLowerCase();
      if (lower !== "inline" && lower !== "clipboard") {
        throw new Error('Clip parameter "source" must be "inline" or "clipboard".');
      }
      source = lower;
    } else if (key === "content") {
      if (value) {
        if (hasDisallowedContentControl(value)) {
          throw new Error("Clip content contains unsupported control characters.");
        }
        const normalized = value.replace(/\r\n?/g, "\n");
        if (!normalized.trim()) throw new Error("Clip content cannot be empty.");
        const withNewline = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
        if (utf8ByteLength(value) > EPIZEN_CLIP_MAX_INLINE_BYTES || utf8ByteLength(withNewline) > EPIZEN_CLIP_MAX_INLINE_BYTES) {
          throw new Error("Inline clip content exceeds the 24 KB limit.");
        }
        content = withNewline;
      }
    } else if (key === "url") {
      const clean = value.trim();
      if (clean) {
        const valid = validateExternalUrl(clean);
        if (!valid) throw new Error("Only valid http or https links without credentials can be clipped.");
        url = valid;
      }
    } else if (key === "open") {
      const lower = value.trim().toLowerCase();
      if (lower === "1" || lower === "true") open = true;
      else if (lower === "0" || lower === "false") open = false;
      else throw new Error('Clip parameter "open" must be 1, 0, true, or false.');
    }
  }

  if (!kind) throw new Error("Clip link must include kind=note or kind=library.");
  if (!title) throw new Error("Clip link must include a valid title.");
  const resolvedSource: ClipRouteSource = source ?? "inline";

  if (kind === "library") {
    if (!media) throw new Error("Library clip links must specify a valid media kind.");
    if (folder) throw new Error("Library clip links cannot specify a folder override.");
  } else if (media) {
    throw new Error("Note clip links cannot specify a library media kind.");
  }

  if (resolvedSource === "inline" && !content) {
    throw new Error("Inline clip links must include non-empty content.");
  }
  if (resolvedSource === "clipboard" && content) {
    throw new Error("Clip links with source=clipboard cannot also carry inline content.");
  }

  return {
    kind,
    title,
    media,
    folder,
    source: resolvedSource,
    content,
    url,
    open: open ?? true
  };
}

function serializeDeepLink(url?: string, title?: string, text?: string): string {
  const params: string[] = [];
  if (url) params.push(`url=${encodeURIComponent(url)}`);
  if (title) params.push(`title=${encodeURIComponent(title)}`);
  if (text) params.push(`text=${encodeURIComponent(text)}`);
  return `epizen://capture?${params.join("&")}`;
}

function serializeClipUri(params: {
  kind: ClipRouteKind;
  title: string;
  media?: LibraryMediaKind;
  folder?: string;
  source: ClipRouteSource;
  content?: string;
  url?: string;
  open?: boolean;
}): string {
  const pairs: string[] = [
    `kind=${encodeURIComponent(params.kind)}`,
    `title=${encodeURIComponent(params.title)}`
  ];
  if (params.kind === "library" && params.media) {
    pairs.push(`media=${encodeURIComponent(CLIP_MEDIA_QUERY_VALUE[params.media])}`);
  }
  if (params.kind === "note" && params.folder) {
    pairs.push(`folder=${encodeURIComponent(params.folder)}`);
  }
  pairs.push(`source=${params.source}`);
  if (params.source === "inline" && params.content) {
    pairs.push(`content=${encodeURIComponent(params.content)}`);
  }
  if (params.url) {
    pairs.push(`url=${encodeURIComponent(params.url)}`);
  }
  if (params.open !== undefined) {
    pairs.push(`open=${params.open ? "1" : "0"}`);
  }
  return `epizen://clip?${pairs.join("&")}`;
}

/**
 * Builds a strictly compliant `epizen://clip?...` URI for Note and Library clips,
 * choosing `source=inline` when content <= 24 KiB and total URI <= 64 KiB,
 * `source=clipboard` (strictly omitting `content`) up to 512 KiB, and `download-only` above 512 KiB.
 */
export function buildClipUri(input: BuildClipUriInput): BuildClipUriResult {
  const { title: sanitizedTitle, truncated: truncatedTitle } = prepareClipTitle(input.title);
  const sanitizedUrl = input.url ? sanitizeExternalUrlForClip(input.url) : undefined;
  const sanitizedFolder = input.kind === "note" ? sanitizeClipFolder(input.folder) || undefined : undefined;
  const media: LibraryMediaKind | undefined =
    input.kind === "library" ? (input.media ?? "book") : undefined;

  const fallbackContent = sanitizedUrl
    ? `# ${sanitizedTitle}\n\n${sanitizedUrl}\n`
    : `# ${sanitizedTitle}\n`;
  const normalizedContent = normalizeClipMarkdown(input.content) || fallbackContent;
  const contentBytes = utf8ByteLength(normalizedContent);
  const titleBytes = utf8ByteLength(sanitizedTitle);
  const urlBytes = sanitizedUrl ? utf8ByteLength(sanitizedUrl) : 0;

  if (contentBytes > EPIZEN_CLIP_MAX_CONTENT_BYTES) {
    return {
      mode: "download-only",
      deepLinkUrl: "",
      normalizedContent,
      sanitizedTitle,
      sanitizedFolder,
      truncatedTitle,
      overflowReason: `Clip is ${formatByteSize(contentBytes)}, exceeding Epizen's 512 KB cap. Downloads .md and copies Markdown instead.`,
      bytes: {
        urlParam: urlBytes,
        titleParam: titleBytes,
        contentBytes,
        totalDeepLink: 0
      }
    };
  }

  // Prefer pure inline URI (does not touch clipboard) when content <= 24 KiB and encoded URI <= 64 KiB.
  if (contentBytes <= EPIZEN_CLIP_MAX_INLINE_BYTES) {
    const inlineUri = serializeClipUri({
      kind: input.kind,
      title: sanitizedTitle,
      media,
      folder: sanitizedFolder,
      source: "inline",
      content: normalizedContent,
      url: sanitizedUrl,
      open: input.open ?? true
    });
    const inlineUriBytes = utf8ByteLength(inlineUri);
    if (inlineUriBytes <= EPIZEN_CLIP_MAX_URI_BYTES) {
      parseEpizenClipUrl(inlineUri);
      return {
        mode: "inline",
        deepLinkUrl: inlineUri,
        normalizedContent,
        sanitizedTitle,
        sanitizedFolder,
        truncatedTitle,
        bytes: {
          urlParam: urlBytes,
          titleParam: titleBytes,
          contentBytes,
          totalDeepLink: inlineUriBytes
        }
      };
    }
  }

  // Clipboard-backed handoff (content > 24 KiB or encoded URI > 64 KiB, up to 512 KiB).
  // `content` MUST be omitted when `source=clipboard`.
  const clipboardUri = serializeClipUri({
    kind: input.kind,
    title: sanitizedTitle,
    media,
    folder: sanitizedFolder,
    source: "clipboard",
    url: sanitizedUrl,
    open: input.open ?? true
  });
  const clipboardUriBytes = utf8ByteLength(clipboardUri);
  parseEpizenClipUrl(clipboardUri);

  return {
    mode: "clipboard",
    deepLinkUrl: clipboardUri,
    normalizedContent,
    sanitizedTitle,
    sanitizedFolder,
    truncatedTitle,
    overflowReason: `Large clip (${formatByteSize(contentBytes)}) — writes Markdown to clipboard and opens Epizen review.`,
    bytes: {
      urlParam: urlBytes,
      titleParam: titleBytes,
      contentBytes,
      totalDeepLink: clipboardUriBytes
    }
  };
}

/**
 * Builds a strictly compliant `epizen://capture?...` URL, clamping UTF-8 byte lengths
 * for both raw parameter limits and the 24 KB encoded total URI ceiling.
 */
export function buildEpizenCaptureUrl(input: BuildCaptureUrlInput): BuildCaptureUrlResult {
  const validUrl = input.url ? validateExternalUrl(input.url) : undefined;
  const rawTitle = (input.title ?? "").replace(/[\r\n\t]+/g, " ").trim();
  const rawText = (input.text ?? "").replace(/\r\n?/g, "\n").trim();

  let title = rawTitle ? truncateUtf8ToBytes(rawTitle, EPIZEN_MAX_TITLE_BYTES, "…") : undefined;
  const truncatedTitle = Boolean(rawTitle && title !== rawTitle);

  let text = rawText ? truncateUtf8ToBytes(rawText, EPIZEN_MAX_TEXT_BYTES, "…") : undefined;
  let truncatedText = Boolean(rawText && text !== rawText);

  if (!validUrl && !text) {
    text = title || "Web clip";
  }

  let deepLinkUrl = serializeDeepLink(validUrl, title, text);

  // Guard against percent-encoding expansion pushing total URI past Epizen's 24 KB ceiling.
  if (utf8ByteLength(deepLinkUrl) > EPIZEN_MAX_TOTAL_URL_BYTES && text) {
    const suffix = "\n\n[Full clip copied to clipboard]";
    let lo = 0;
    let hi = utf8ByteLength(text);
    let best = "";
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const candidateText = truncateUtf8ToBytes(rawText, mid, suffix);
      const candidateUri = serializeDeepLink(validUrl, title, candidateText);
      if (utf8ByteLength(candidateUri) <= EPIZEN_MAX_TOTAL_URL_BYTES) {
        best = candidateText;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    text = best || truncateUtf8ToBytes(suffix.trim(), EPIZEN_MAX_TEXT_BYTES);
    truncatedText = true;
    deepLinkUrl = serializeDeepLink(validUrl, title, text);
  }

  // Final guard in case a huge URL + title still nudged over 24 KB.
  if (utf8ByteLength(deepLinkUrl) > EPIZEN_MAX_TOTAL_URL_BYTES && title) {
    title = truncateUtf8ToBytes(title, 180, "…");
    deepLinkUrl = serializeDeepLink(validUrl, title, text);
  }

  parseEpizenCaptureUrl(deepLinkUrl);

  return {
    deepLinkUrl,
    truncatedTitle,
    truncatedText,
    bytes: {
      urlParam: validUrl ? utf8ByteLength(validUrl) : 0,
      titleParam: title ? utf8ByteLength(title) : 0,
      textParam: text ? utf8ByteLength(text) : 0,
      totalDeepLink: utf8ByteLength(deepLinkUrl)
    }
  };
}

export function sanitizeFileName(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 96);
  return `${cleaned || "Epizen Clip"}.md`;
}

/**
 * Produces both the complete untruncated Markdown output and a validated Epizen deep-link plan:
 * - Today -> `epizen://capture?...` (with automatic clipboard overflow above 16 KB / 24 KB)
 * - Note & Library -> direct `epizen://clip?...` (inline <= 24 KiB / 64 KiB URI, clipboard bridge <= 512 KiB, download fallback > 512 KiB)
 */
export function planEpizenClip(
  page: ExtractedPage,
  draft: ClipDraft,
  customTemplates: readonly ClipTemplate[] = [],
  now: Date = new Date()
): EpizenDeepLinkPlan {
  const template = findTemplateById(draft.templateId, customTemplates);
  const context = buildTemplateContext(page, draft, now);
  const fullMarkdown = renderTemplate(template.body, context);
  const suggestedFileName = sanitizeFileName(context.title);

  if (draft.destination === "today") {
    const built = buildEpizenCaptureUrl({
      url: context.url,
      title: context.title,
      text: fullMarkdown
    });
    const contentBytes = utf8ByteLength(fullMarkdown);

    if (built.truncatedText) {
      return {
        route: "capture",
        deliveryMode: "clipboard",
        deepLinkUrl: built.deepLinkUrl,
        fullMarkdown,
        suggestedFileName,
        needsClipboardHandoff: true,
        modeLabel: `Clipboard bridge · ${formatByteSize(contentBytes)}`,
        overflowReason:
          "Clip exceeded Epizen's 16 KB / 24 KB capture ceiling. Full Markdown copies to clipboard alongside the capture.",
        bytes: {
          ...built.bytes,
          contentBytes
        }
      };
    }

    return {
      route: "capture",
      deliveryMode: "direct",
      deepLinkUrl: built.deepLinkUrl,
      fullMarkdown,
      suggestedFileName,
      needsClipboardHandoff: false,
      modeLabel: `${formatByteSize(built.bytes.totalDeepLink)} / 24 KB`,
      bytes: {
        ...built.bytes,
        contentBytes
      }
    };
  }

  // Note & Library destinations use Epizen's direct `epizen://clip` route (PR #83 / ADR-0010).
  const clipResult = buildClipUri({
    kind: draft.destination,
    title: context.title,
    content: fullMarkdown,
    media: draft.destination === "library" ? draft.libraryKind : undefined,
    folder: draft.destination === "note" ? draft.noteFolder : undefined,
    url: context.url,
    open: true
  });

  if (clipResult.mode === "download-only") {
    return {
      route: "download-only",
      deliveryMode: "download-only",
      deepLinkUrl: "",
      fullMarkdown: clipResult.normalizedContent,
      suggestedFileName,
      needsClipboardHandoff: true,
      modeLabel: `Download .md · ${formatByteSize(clipResult.bytes.contentBytes)}`,
      overflowReason: clipResult.overflowReason,
      bytes: {
        urlParam: clipResult.bytes.urlParam,
        titleParam: clipResult.bytes.titleParam,
        textParam: 0,
        contentBytes: clipResult.bytes.contentBytes,
        totalDeepLink: 0
      }
    };
  }

  const isClipboard = clipResult.mode === "clipboard";
  const targetLabel =
    draft.destination === "library"
      ? `${suggestLibraryFolder(draft.libraryKind)}/`
      : clipResult.sanitizedFolder
        ? `${clipResult.sanitizedFolder}/`
        : "vault root";

  const helperReason = isClipboard
    ? `Large clip (${formatByteSize(clipResult.bytes.contentBytes)}) — copies to clipboard and opens Epizen review for ${targetLabel}.`
    : draft.destination === "library"
      ? `Opens Epizen review for ${targetLabel} via direct link.`
      : undefined;

  return {
    route: "clip",
    deliveryMode: clipResult.mode,
    deepLinkUrl: clipResult.deepLinkUrl,
    fullMarkdown: clipResult.normalizedContent,
    suggestedFileName,
    needsClipboardHandoff: isClipboard,
    modeLabel: isClipboard
      ? `Clipboard bridge · ${formatByteSize(clipResult.bytes.contentBytes)}`
      : `Inline · ${formatByteSize(clipResult.bytes.contentBytes)}`,
    overflowReason: helperReason,
    bytes: {
      urlParam: clipResult.bytes.urlParam,
      titleParam: clipResult.bytes.titleParam,
      textParam: 0,
      contentBytes: clipResult.bytes.contentBytes,
      totalDeepLink: clipResult.bytes.totalDeepLink
    }
  };
}
