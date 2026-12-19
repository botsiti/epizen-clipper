import { resolveAbsoluteUrl } from "./url";

export interface JsonLdNode {
  "@type"?: string | string[];
  [key: string]: unknown;
}

export interface HeadMetadata {
  title?: string;
  description?: string;
  siteName?: string;
  author?: string;
  published?: string;
  imageUrl?: string;
  faviconUrl?: string;
  canonicalHref?: string;
  ogType?: string;
  keywords: string[];
  schemaNodes: JsonLdNode[];
}

function cleanText(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed || undefined;
}

function getMeta(doc: Document, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const content = el?.getAttribute("content") ?? el?.getAttribute("href");
    const cleaned = cleanText(content);
    if (cleaned) return cleaned;
  }
  return undefined;
}

function flattenJsonLd(value: unknown, out: JsonLdNode[]): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) flattenJsonLd(item, out);
    return;
  }
  const obj = value as JsonLdNode;
  if (obj["@type"]) {
    out.push(obj);
  }
  if (Array.isArray(obj["@graph"])) {
    for (const item of obj["@graph"]) flattenJsonLd(item, out);
  }
  if (obj.mainEntity && typeof obj.mainEntity === "object") {
    flattenJsonLd(obj.mainEntity, out);
  }
}

export function extractJsonLdNodes(doc: Document): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];
  const scripts = doc.querySelectorAll("script[type=\"application/ld+json\"]");
  for (const script of Array.from(scripts)) {
    const raw = script.textContent?.trim();
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      flattenJsonLd(parsed, nodes);
    } catch {
      // Ignore malformed JSON-LD blocks on real-world pages.
    }
  }
  return nodes;
}

export function schemaTypesOf(node: JsonLdNode): string[] {
  const raw = node["@type"];
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return list
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/^https?:\/\/schema\.org\//i, "").trim());
}

export function findSchemaNode(nodes: readonly JsonLdNode[], wantedTypes: readonly string[]): JsonLdNode | undefined {
  const wanted = new Set(wantedTypes.map((t) => t.toLowerCase()));
  return nodes.find((node) => schemaTypesOf(node).some((t) => wanted.has(t.toLowerCase())));
}

export function readSchemaString(value: unknown): string | undefined {
  if (typeof value === "string") return cleanText(value);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = readSchemaString(item);
      if (found) return found;
    }
    return undefined;
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return readSchemaString(obj.name ?? obj.title ?? obj.url ?? obj["@value"]);
  }
  return undefined;
}

export function readSchemaNames(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === "string") {
    return value
      .split(/[,;/]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => readSchemaNames(item));
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const single = readSchemaString(obj.name ?? obj.alternateName ?? obj.title);
    return single ? [single] : [];
  }
  return [];
}

export function readSchemaImageUrl(value: unknown, baseUrl: string): string | undefined {
  if (typeof value === "string") return resolveAbsoluteUrl(value, baseUrl);
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = readSchemaImageUrl(item, baseUrl);
      if (found) return found;
    }
    return undefined;
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return readSchemaImageUrl(obj.url ?? obj.contentUrl ?? obj.thumbnailUrl, baseUrl);
  }
  return undefined;
}

export function parseIsoDuration(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(trimmed);
  if (!match) return undefined;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Math.round(Number(match[4] ?? 0));
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : undefined;
}

export function extractYear(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const match = /\b((?:18|19|20)\d{2})\b/.exec(raw);
  return match?.[1];
}

export function normalizeDateIso(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoPrefix) return isoPrefix[1];
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return undefined;
}

function findFaviconUrl(doc: Document, baseUrl: string): string | undefined {
  const candidates = [
    "link[rel=\"apple-touch-icon\"]",
    "link[rel=\"icon\"][sizes=\"32x32\"]",
    "link[rel=\"icon\"][type=\"image/svg+xml\"]",
    "link[rel=\"icon\"]",
    "link[rel=\"shortcut icon\"]"
  ];
  for (const selector of candidates) {
    const href = doc.querySelector(selector)?.getAttribute("href");
    const resolved = resolveAbsoluteUrl(href, baseUrl);
    if (resolved) return resolved;
  }
  try {
    const origin = new URL(baseUrl).origin;
    return `${origin}/favicon.ico`;
  } catch {
    return undefined;
  }
}

export function extractHeadMetadata(doc: Document, pageUrl: string): HeadMetadata {
  const schemaNodes = extractJsonLdNodes(doc);
  const primarySchema = findSchemaNode(schemaNodes, [
    "Article",
    "NewsArticle",
    "BlogPosting",
    "TechArticle",
    "VideoObject",
    "Book",
    "Movie",
    "MusicAlbum",
    "PodcastEpisode",
    "PodcastSeries",
    "WebPage"
  ]);

  const title =
    getMeta(doc, [
      "meta[property=\"og:title\"]",
      "meta[name=\"twitter:title\"]",
      "meta[name=\"citation_title\"]"
    ]) ??
    readSchemaString(primarySchema?.headline ?? primarySchema?.name) ??
    cleanText(doc.title);

  const description =
    getMeta(doc, [
      "meta[property=\"og:description\"]",
      "meta[name=\"description\"]",
      "meta[name=\"twitter:description\"]"
    ]) ?? readSchemaString(primarySchema?.description);

  const siteName =
    getMeta(doc, ["meta[property=\"og:site_name\"]", "meta[name=\"application-name\"]"]) ??
    readSchemaString(primarySchema?.publisher);

  const author =
    getMeta(doc, [
      "meta[name=\"author\"]",
      "meta[property=\"article:author\"]",
      "meta[name=\"parsely-author\"]",
      "meta[name=\"citation_author\"]"
    ]) ??
    (readSchemaNames(primarySchema?.author).join(", ") || undefined);

  const publishedRaw =
    getMeta(doc, [
      "meta[property=\"article:published_time\"]",
      "meta[name=\"date\"]",
      "meta[name=\"pubdate\"]",
      "meta[itemprop=\"datePublished\"]",
      "meta[name=\"citation_publication_date\"]"
    ]) ??
    readSchemaString(primarySchema?.datePublished ?? primarySchema?.uploadDate) ??
    cleanText(doc.querySelector("time[datetime]")?.getAttribute("datetime"));

  const imageCandidate =
    getMeta(doc, [
      "meta[property=\"og:image:secure_url\"]",
      "meta[property=\"og:image\"]",
      "meta[name=\"twitter:image\"]",
      "meta[name=\"twitter:image:src\"]"
    ]) ?? readSchemaImageUrl(primarySchema?.image ?? primarySchema?.thumbnailUrl, pageUrl);

  const canonicalHref = cleanText(doc.querySelector("link[rel=\"canonical\"]")?.getAttribute("href"));
  const ogType = getMeta(doc, ["meta[property=\"og:type\"]"]);

  const rawKeywords =
    getMeta(doc, ["meta[name=\"keywords\"]", "meta[property=\"article:tag\"]"]) ??
    readSchemaNames(primarySchema?.keywords).join(",");
  const keywords = rawKeywords
    ? rawKeywords
        .split(",")
        .map((k) => k.trim())
        .filter((k) => k.length > 0 && k.length <= 32)
        .slice(0, 8)
    : [];

  return {
    title,
    description,
    siteName,
    author,
    published: normalizeDateIso(publishedRaw),
    imageUrl: resolveAbsoluteUrl(imageCandidate, pageUrl),
    faviconUrl: findFaviconUrl(doc, pageUrl),
    canonicalHref,
    ogType,
    keywords,
    schemaNodes
  };
}
