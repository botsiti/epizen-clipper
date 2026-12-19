import {
  formatLibraryFrontmatter,
  formatLibraryOverviewLink,
  formatLocalDate,
  suggestLibraryFolder
} from "./libraryFormatter";
import type { ClipDestination, ClipDraft, ClipTemplate, ExtractedPage } from "./types";

export const BUILT_IN_TEMPLATES: readonly ClipTemplate[] = [
  {
    id: "daily-capture",
    name: "Daily Capture",
    destination: "today",
    builtIn: true,
    body: [
      "{{#if note}}{{note}}{{/if}}",
      "{{#if highlights}}{{highlights}}{{/if}}",
      "{{#if tags}}{{tags}}{{/if}}"
    ].join("\n\n")
  },
  {
    id: "video-note",
    name: "Video Note",
    destination: "today",
    builtIn: true,
    body: [
      "{{#if channel}}Channel: {{channel}}{{#if duration}} ({{duration}}){{/if}}{{/if}}",
      "{{#if note}}{{note}}{{/if}}",
      "{{#if highlights}}{{highlights}}{{/if}}",
      "{{#if tags}}{{tags}}{{/if}}"
    ].join("\n\n")
  },
  {
    id: "highlights-only",
    name: "Highlights Only",
    destination: "today",
    builtIn: true,
    body: [
      "{{#if highlights}}{{highlights}}{{/if}}",
      "{{#if note}}{{note}}{{/if}}",
      "{{#if tags}}{{tags}}{{/if}}"
    ].join("\n\n")
  },
  {
    id: "full-article",
    name: "Full Article Note",
    destination: "note",
    builtIn: true,
    body: [
      "---",
      "title: \"{{titleEscaped}}\"",
      "source: \"{{url}}\"",
      "{{#if author}}author: \"{{authorEscaped}}\"{{/if}}",
      "{{#if published}}published: {{published}}{{/if}}",
      "clipped: {{date}}",
      "{{#if readingTime}}reading_time: \"{{readingTime}}\"{{/if}}",
      "{{#if thumbnail}}cover: \"{{thumbnail}}\"{{/if}}",
      "{{#if tagYamlList}}tags:\n{{tagYamlList}}{{/if}}",
      "---",
      "",
      "# {{title}}",
      "",
      "{{#if thumbnail}}![{{title}}]({{thumbnail}}){{/if}}",
      "{{#if note}}## Notes\n\n{{note}}{{/if}}",
      "{{#if highlights}}## Highlights\n\n{{highlights}}{{/if}}",
      "{{#if content}}{{content}}{{/if}}"
    ].join("\n")
  },
  {
    id: "library-item",
    name: "Library Item",
    destination: "library",
    builtIn: true,
    body: [
      "{{libraryFrontmatter}}",
      "",
      "{{libraryOverview}}",
      "",
      "{{#if thumbnail}}![{{title}}]({{thumbnail}}){{/if}}",
      "{{#if url}}Source: [{{title}}]({{url}}){{/if}}",
      "{{#if note}}{{note}}{{/if}}",
      "{{#if highlights}}### Highlights\n\n{{highlights}}{{/if}}"
    ].join("\n")
  }
];

export const TEMPLATE_VARIABLES = [
  "title",
  "url",
  "author",
  "date",
  "domain",
  "thumbnail",
  "content",
  "highlights",
  "note",
  "tags",
  "excerpt",
  "readingTime",
  "duration",
  "channel"
] as const;

export interface TemplateContext {
  title: string;
  titleEscaped: string;
  url: string;
  author: string;
  authorEscaped: string;
  published: string;
  date: string;
  domain: string;
  thumbnail: string;
  content: string;
  highlights: string;
  note: string;
  tags: string;
  tagYamlList: string;
  excerpt: string;
  readingTime: string;
  duration: string;
  channel: string;
  libraryFrontmatter: string;
  libraryOverview: string;
  libraryFolder: string;
}

function escapeDoubleQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\r?\n/g, " ").trim();
}

function formatHighlightsForDestination(
  page: ExtractedPage,
  destination: ClipDestination
): string {
  const quotes: string[] = [];
  for (const hl of page.highlights) {
    const clean = hl.text.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    quotes.push(destination === "today" ? `"${clean}"` : `> ${clean}`);
  }
  if (!quotes.length && page.selectedText?.trim()) {
    const clean = page.selectedText.replace(/\s+/g, " ").trim();
    quotes.push(destination === "today" ? `"${clean}"` : `> ${clean}`);
  }
  return quotes.join(destination === "today" ? "\n" : "\n\n");
}

function normalizeHashTag(raw: string): string | undefined {
  const cleaned = raw
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_/-]/gu, "");
  return cleaned || undefined;
}

export function buildTemplateContext(
  page: ExtractedPage,
  draft: ClipDraft,
  now: Date = new Date()
): TemplateContext {
  const activeUrl =
    draft.includeTimestamp && page.video?.timestampedUrl ? page.video.timestampedUrl : draft.url;
  const cleanTags = draft.tags
    .map(normalizeHashTag)
    .filter((t): t is string => Boolean(t));
  const uniqueTags = [...new Set(cleanTags)];

  const genres = draft.libraryGenres
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);

  const libraryFrontmatter = formatLibraryFrontmatter({
    kind: draft.libraryKind,
    title: draft.title,
    maker: draft.libraryMaker || page.author,
    year: draft.libraryYear,
    genres,
    rating: draft.libraryRating,
    tracks: page.library?.tracks,
    url: activeUrl,
    now
  });

  const author = page.video?.channel ?? (draft.libraryMaker || page.author || "");
  const content =
    draft.destination === "note" || draft.includeFullContent ? page.contentMarkdown : "";

  return {
    title: draft.title.trim() || page.title,
    titleEscaped: escapeDoubleQuoted(draft.title.trim() || page.title),
    url: activeUrl,
    author,
    authorEscaped: escapeDoubleQuoted(author),
    published: page.published ?? "",
    date: formatLocalDate(now),
    domain: page.domain,
    thumbnail: page.imageUrl ?? "",
    content,
    highlights: formatHighlightsForDestination(page, draft.destination),
    note: draft.note.trim(),
    tags: uniqueTags.map((t) => `#${t}`).join(" "),
    tagYamlList: uniqueTags.map((t) => `  - ${t}`).join("\n"),
    excerpt: page.excerpt,
    readingTime: page.readingTimeMinutes > 0 ? `${page.readingTimeMinutes} min read` : "",
    duration: page.video?.durationLabel ?? "",
    channel: page.video?.channel ?? "",
    libraryFrontmatter,
    libraryOverview: formatLibraryOverviewLink(draft.libraryKind, now.getFullYear()),
    libraryFolder: suggestLibraryFolder(draft.libraryKind)
  };
}

/**
 * Renders lightweight `{{variable}}` and `{{#if variable}}...{{/if}}` templates cleanly,
 * collapsing empty conditional blocks without leaving extra blank lines.
 */
export function renderTemplate(templateBody: string, context: TemplateContext): string {
  const values = context as unknown as Record<string, string>;

  let output = templateBody;
  const ifRegex = /\{\{#if\s+([a-zA-Z0-9_]+)\}\}([\s\S]*?)\{\{\/if\}\}/g;
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    output = output.replace(ifRegex, (_match, key: string, inner: string) => {
      changed = true;
      const val = values[key];
      return val && val.trim().length > 0 ? inner : "";
    });
    if (!changed) break;
  }

  output = output.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return values[key] ?? "";
  });

  return output
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function getAllTemplates(customTemplates: readonly ClipTemplate[]): ClipTemplate[] {
  const byId = new Map<string, ClipTemplate>();
  for (const tpl of BUILT_IN_TEMPLATES) {
    byId.set(tpl.id, tpl);
  }
  for (const tpl of customTemplates) {
    byId.set(tpl.id, { ...tpl, builtIn: false });
  }
  return [...byId.values()];
}

export function findTemplateById(
  id: string,
  customTemplates: readonly ClipTemplate[]
): ClipTemplate {
  const all = getAllTemplates(customTemplates);
  return all.find((t) => t.id === id) ?? BUILT_IN_TEMPLATES[0]!;
}

export function exportTemplatesJson(customTemplates: readonly ClipTemplate[]): string {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    templates: customTemplates.map(({ id, name, destination, body }) => ({
      id,
      name,
      destination,
      body
    }))
  };
  return JSON.stringify(payload, null, 2);
}

export function importTemplatesJson(rawJson: string): ClipTemplate[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Invalid JSON file. Check the syntax and try again.");
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).templates)
      ? (parsed as Record<string, unknown>).templates
      : null;

  if (!Array.isArray(list)) {
    throw new Error("Expected a JSON object with a \"templates\" array.");
  }

  const validDestinations = new Set<ClipDestination>(["today", "note", "library"]);
  const imported: ClipTemplate[] = [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const destination = typeof obj.destination === "string" ? (obj.destination as ClipDestination) : "today";
    const body = typeof obj.body === "string" ? obj.body : "";
    if (!id || !name || !body.trim() || !validDestinations.has(destination)) {
      throw new Error("Each template requires id, name, destination (today|note|library), and body.");
    }
    imported.push({ id, name, destination, body, builtIn: false });
  }

  if (!imported.length) {
    throw new Error("No valid templates were found in the imported JSON.");
  }
  return imported;
}
