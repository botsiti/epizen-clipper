import { extractPageFromDocument } from "../core/extractor";
import { loadHighlightsForUrl } from "../core/storage";
import type { ExtractedPage } from "../core/types";
import { canonicalizeUrl } from "../core/url";
import "./highlighterCore";

export async function run(): Promise<ExtractedPage> {
  const canonicalHref = document.querySelector("link[rel=\"canonical\"]")?.getAttribute("href");
  const canonical = canonicalizeUrl(window.location.href, canonicalHref);

  const liveHighlights = window.__epizenClipperHighlighter?.getHighlights();
  const storedHighlights = liveHighlights ?? (await loadHighlightsForUrl(canonical));

  return extractPageFromDocument(document, {
    pageUrl: window.location.href,
    highlights: storedHighlights
  });
}
