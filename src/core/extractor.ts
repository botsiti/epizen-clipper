import { detectPageEntity } from "./detectors";
import { extractReadableContent } from "./reader";
import { extractHeadMetadata } from "./schema";
import type { ClipDestination, ExtractedPage, PageHighlight, PageKind } from "./types";
import { canonicalizeUrl, extractDomain } from "./url";

export interface ExtractOptions {
  pageUrl?: string;
  selectedText?: string;
  highlights?: PageHighlight[];
}

function normalizeTag(raw: string): string | undefined {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9/_-]/g, "");
  if (!cleaned || cleaned.length > 28) return undefined;
  return cleaned;
}

function dedupeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const norm = normalizeTag(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out.slice(0, 6);
}

function readWindowSelection(doc: Document): string | undefined {
  const text = doc.defaultView?.getSelection?.()?.toString().trim();
  return text || undefined;
}

export function extractPageFromDocument(
  doc: Document,
  options: ExtractOptions = {}
): ExtractedPage {
  const rawUrl = options.pageUrl ?? doc.location?.href ?? "https://example.com";
  const head = extractHeadMetadata(doc, rawUrl);
  const canonicalUrl = canonicalizeUrl(rawUrl, head.canonicalHref);
  const domain = extractDomain(canonicalUrl);
  const detected = detectPageEntity(doc, rawUrl, head);

  const title = detected?.title ?? head.title ?? domain ?? "Untitled page";
  const readable = extractReadableContent(doc, canonicalUrl, title, head.description);

  const selectedText = options.selectedText?.trim() || readWindowSelection(doc);
  const highlights = options.highlights ?? [];

  let kind: PageKind = detected?.kind ?? "link";
  if (!detected) {
    const isArticleOg = head.ogType?.toLowerCase() === "article";
    const hasArticleEl = Boolean(doc.querySelector("article"));
    if (isArticleOg || (hasArticleEl && readable.wordCount >= 140) || readable.wordCount >= 260) {
      kind = "article";
    }
  }

  let suggestedDestination: ClipDestination = "today";
  if (kind === "library") {
    suggestedDestination = "library";
  } else if (kind === "article" && readable.wordCount >= 350 && !selectedText && highlights.length === 0) {
    suggestedDestination = "note";
  }

  const baseTags: string[] = [];
  if (detected?.suggestedTags.length) {
    baseTags.push(...detected.suggestedTags);
  } else if (kind === "article") {
    baseTags.push("reading");
  }
  for (const kw of head.keywords.slice(0, 3)) {
    baseTags.push(kw);
  }

  return {
    url: rawUrl,
    canonicalUrl,
    domain,
    title,
    siteName: head.siteName,
    description: head.description,
    author: detected?.author ?? head.author,
    published: head.published,
    faviconUrl: head.faviconUrl,
    imageUrl: detected?.imageUrl ?? head.imageUrl,
    kind,
    suggestedDestination,
    suggestedTags: dedupeTags(baseTags),
    wordCount: readable.wordCount,
    readingTimeMinutes: readable.readingTimeMinutes,
    excerpt: readable.excerpt || head.description || "",
    contentMarkdown: readable.markdown,
    selectedText,
    video: detected?.video,
    library: detected?.library,
    repo: detected?.repo,
    highlights
  };
}
