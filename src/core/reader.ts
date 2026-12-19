import { htmlElementToMarkdown } from "./htmlToMarkdown";

export interface ReadableContent {
  markdown: string;
  wordCount: number;
  readingTimeMinutes: number;
  excerpt: string;
}

const NOISE_SELECTORS = [
  "script",
  "style",
  "noscript",
  "template",
  "nav",
  "footer",
  "aside",
  "form",
  "dialog",
  "[role=\"navigation\"]",
  "[role=\"banner\"]",
  "[role=\"contentinfo\"]",
  "[role=\"complementary\"]",
  "[role=\"search\"]",
  "[aria-hidden=\"true\"]",
  "[hidden]",
  ".cookie-banner",
  ".cookie-consent",
  ".newsletter",
  ".subscribe",
  ".share-buttons",
  ".social-share",
  ".related-posts",
  ".comments",
  "#comments",
  ".sidebar",
  ".toc-sidebar",
  ".advertisement",
  ".ad-container"
];

const BOILERPLATE_PATTERN = /(?:comment|footer|header|sidebar|cookie|consent|newsletter|subscribe|promo|advert|sponsor|social|share|related|recommend|breadcrumb|pagination|modal|popup)/i;
const CONTENT_PATTERN = /(?:article|post|entry|content|markdown|prose|story|body|reader|doc|tutorial)/i;

function linkDensity(el: Element): number {
  const textLen = (el.textContent ?? "").trim().length;
  if (textLen === 0) return 1;
  let linkLen = 0;
  for (const a of Array.from(el.querySelectorAll("a"))) {
    linkLen += (a.textContent ?? "").trim().length;
  }
  return linkLen / textLen;
}

function scoreCandidate(el: Element): number {
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 120) return 0;

  const paragraphs = Array.from(el.querySelectorAll("p"));
  let paragraphScore = 0;
  for (const p of paragraphs) {
    const pText = (p.textContent ?? "").trim();
    if (pText.length < 25) continue;
    paragraphScore += Math.min(pText.length, 600);
    const commas = (pText.match(/[,.;:!?]/g) ?? []).length;
    paragraphScore += commas * 18;
  }

  const codeBlocks = el.querySelectorAll("pre").length * 140;
  const headings = el.querySelectorAll("h2, h3").length * 60;
  const tag = el.tagName.toUpperCase();
  const tagBonus = tag === "ARTICLE" ? 240 : tag === "MAIN" ? 180 : 0;

  const classAndId = `${el.className ?? ""} ${el.id ?? ""}`;
  let hintBonus = 0;
  if (CONTENT_PATTERN.test(classAndId)) hintBonus += 150;
  if (BOILERPLATE_PATTERN.test(classAndId)) hintBonus -= 220;

  const baseScore = Math.max(paragraphScore, text.length * 0.45) + codeBlocks + headings + tagBonus + hintBonus;
  const density = linkDensity(el);
  return baseScore * (1 - Math.min(density, 0.85));
}

function pickContentRoot(cloneBody: Element): Element {
  const semanticCandidates = Array.from(
    cloneBody.querySelectorAll(
      "article, main, [role=\"main\"], .markdown-body, .post-content, .article-content, .entry-content, .prose, section, div"
    )
  );

  let bestEl: Element = cloneBody;
  let bestScore = scoreCandidate(cloneBody) * 0.75;

  for (const candidate of semanticCandidates) {
    const score = scoreCandidate(candidate);
    if (score > bestScore) {
      bestScore = score;
      bestEl = candidate;
    }
  }
  return bestEl;
}

function stripDuplicateLeadingTitle(root: Element, pageTitle: string): void {
  const firstH1 = root.querySelector("h1");
  if (!firstH1) return;
  const h1Norm = (firstH1.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const titleNorm = pageTitle.replace(/\s+/g, " ").trim().toLowerCase();
  if (h1Norm && titleNorm && (titleNorm === h1Norm || titleNorm.startsWith(h1Norm) || h1Norm.startsWith(titleNorm))) {
    firstH1.remove();
  }
}

export function countWords(markdown: string): number {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]/g, " ")
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export function buildExcerpt(markdown: string, fallbackDescription?: string, maxChars = 240): string {
  const blocks = markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(
      (block) =>
        block.length > 0 &&
        !block.startsWith("#") &&
        !block.startsWith("```") &&
        !block.startsWith("![") &&
        !block.startsWith("|") &&
        block !== "---"
    );

  const source = blocks[0] ?? fallbackDescription ?? "";
  const plain = source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/^>\s?/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!plain) return "";
  if (plain.length <= maxChars) return plain;

  const sliced = plain.slice(0, maxChars);
  const sentenceStop = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("! "), sliced.lastIndexOf("? "));
  if (sentenceStop >= maxChars * 0.55) {
    return sliced.slice(0, sentenceStop + 1).trim();
  }
  const wordStop = sliced.lastIndexOf(" ");
  return `${(wordStop > 80 ? sliced.slice(0, wordStop) : sliced).trim()}…`;
}

export function extractReadableContent(
  doc: Document,
  baseUrl: string,
  pageTitle: string,
  fallbackDescription?: string
): ReadableContent {
  if (!doc.body) {
    const excerpt = buildExcerpt("", fallbackDescription);
    return { markdown: "", wordCount: 0, readingTimeMinutes: 0, excerpt };
  }

  const cloneBody = doc.body.cloneNode(true) as Element;
  for (const selector of NOISE_SELECTORS) {
    for (const node of Array.from(cloneBody.querySelectorAll(selector))) {
      node.remove();
    }
  }

  const contentRoot = pickContentRoot(cloneBody);
  stripDuplicateLeadingTitle(contentRoot, pageTitle);

  const markdown = htmlElementToMarkdown(contentRoot, baseUrl);
  const wordCount = countWords(markdown);
  const readingTimeMinutes = wordCount >= 40 ? Math.max(1, Math.round(wordCount / 220)) : 0;
  const excerpt = buildExcerpt(markdown, fallbackDescription);

  return {
    markdown,
    wordCount,
    readingTimeMinutes,
    excerpt
  };
}
