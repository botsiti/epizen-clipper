import { buildTemplateContext, findTemplateById, renderTemplate } from "./templates";
import type { ClipDraft, ClipTemplate, EpizenDeepLinkPlan, ExtractedPage } from "./types";
import { hasControlCharacters, utf8ByteLength, validateExternalUrl } from "./url";

/**
 * Exact byte limits enforced by botsiti/epiZen `parse_capture_deep_link`
 * in src-tauri/src/quick_entry.rs (origin/main).
 */
export const EPIZEN_MAX_TOTAL_URL_BYTES = 24 * 1024;
export const EPIZEN_MAX_TEXT_BYTES = 16 * 1024;
export const EPIZEN_MAX_TITLE_BYTES = 512;
export const EPIZEN_MAX_EXTERNAL_URL_BYTES = 4096;

const ALLOWED_CAPTURE_PARAMS = new Set(["url", "title", "text"]);
const FORBIDDEN_CAPTURE_PARAMS = new Set(["file", "files", "path", "attachment", "command", "vault"]);

export interface ParsedEpizenCaptureLink {
  url?: string;
  title?: string;
  text?: string;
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
 * Client-side verifier mirroring botsiti/epiZen `parse_capture_deep_link`.
 * Guarantees every emitted deep link passes Epizen desktop validation.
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
    if (FORBIDDEN_CAPTURE_PARAMS.has(key)) {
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

function serializeDeepLink(url?: string, title?: string, text?: string): string {
  const params: string[] = [];
  if (url) params.push(`url=${encodeURIComponent(url)}`);
  if (title) params.push(`title=${encodeURIComponent(title)}`);
  if (text) params.push(`text=${encodeURIComponent(text)}`);
  return `epizen://capture?${params.join("&")}`;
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

  // Self-verify against Epizen's exact parser rules.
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
 * Produces both the complete untruncated Markdown output and a validated `epizen://capture`
 * deep link plan with automatic overflow / clipboard handoff detection.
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

  const activeUrl = context.url;
  const title = context.title;

  if (draft.destination === "today") {
    const built = buildEpizenCaptureUrl({
      url: activeUrl,
      title,
      text: fullMarkdown
    });

    if (built.truncatedText) {
      return {
        deepLinkUrl: built.deepLinkUrl,
        fullMarkdown,
        suggestedFileName,
        needsClipboardHandoff: true,
        overflowReason:
          "Clip exceeded Epizen's 16 KB / 24 KB deep-link ceiling. Full Markdown will copy to clipboard alongside the capture.",
        bytes: built.bytes
      };
    }

    return {
      deepLinkUrl: built.deepLinkUrl,
      fullMarkdown,
      suggestedFileName,
      needsClipboardHandoff: false,
      bytes: built.bytes
    };
  }

  // Note & Library modes produce standalone YAML-frontmatter Markdown notes.
  // We copy the full .md document to clipboard and send a concise summary to Epizen Quick Entry.
  const summaryParts: string[] = [];
  if (draft.destination === "library") {
    const maker = draft.libraryMaker.trim() || context.author;
    const metaBits = [
      draft.libraryKind,
      maker,
      draft.libraryYear.trim(),
      draft.libraryRating.trim() ? `${draft.libraryRating.trim()}/100` : ""
    ].filter(Boolean);
    if (metaBits.length) summaryParts.push(metaBits.join(" · "));
  } else if (context.author || context.readingTime) {
    summaryParts.push([context.author, context.readingTime].filter(Boolean).join(" · "));
  }
  if (context.note) summaryParts.push(context.note);
  if (context.highlights) {
    const plainQuotes = context.highlights
      .split("\n")
      .map((line) => line.replace(/^>\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((q) => `"${q}"`)
      .join("\n");
    if (plainQuotes) summaryParts.push(plainQuotes);
  }
  if (context.tags) summaryParts.push(context.tags);

  const built = buildEpizenCaptureUrl({
    url: activeUrl,
    title,
    text: summaryParts.join("\n\n") || `Saved ${suggestedFileName}`
  });

  return {
    deepLinkUrl: built.deepLinkUrl,
    fullMarkdown,
    suggestedFileName,
    needsClipboardHandoff: true,
    overflowReason:
      draft.destination === "library"
        ? `Formatted for ${context.libraryFolder}/. Copies full Markdown and opens Epizen.`
        : "Full article Markdown with frontmatter. Copies full Markdown and opens Epizen.",
    bytes: built.bytes
  };
}
