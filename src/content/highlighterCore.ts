import type { HighlightColor, PageHighlight } from "../core/types";

export const HIGHLIGHT_PALETTE: Record<
  HighlightColor,
  { label: string; bg: string; bgHover: string; border: string; swatch: string }
> = {
  sage: {
    label: "Sage",
    bg: "rgba(143, 188, 170, 0.28)",
    bgHover: "rgba(143, 188, 170, 0.42)",
    border: "rgba(143, 188, 170, 0.7)",
    swatch: "#8fbcaa"
  },
  amber: {
    label: "Amber",
    bg: "rgba(216, 184, 92, 0.28)",
    bgHover: "rgba(216, 184, 92, 0.42)",
    border: "rgba(216, 184, 92, 0.7)",
    swatch: "#d8b85c"
  },
  sky: {
    label: "Sky",
    bg: "rgba(143, 164, 188, 0.28)",
    bgHover: "rgba(143, 164, 188, 0.42)",
    border: "rgba(143, 164, 188, 0.7)",
    swatch: "#8fa4bc"
  },
  rose: {
    label: "Rose",
    bg: "rgba(223, 124, 131, 0.26)",
    bgHover: "rgba(223, 124, 131, 0.40)",
    border: "rgba(223, 124, 131, 0.68)",
    swatch: "#df7c83"
  }
};

export const HIGHLIGHT_MARK_ATTR = "data-epizen-highlight-id";
export const HIGHLIGHT_COLOR_ATTR = "data-epizen-highlight-color";

export function normalizeHighlightText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function generateHighlightId(now = Date.now()): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 8)
      : Math.random().toString(16).slice(2, 10);
  return `hl-${now.toString(36)}-${rand}`;
}

export function createHighlight(
  rawText: string,
  color: HighlightColor = "sage",
  extra: { prefix?: string; suffix?: string; heading?: string; now?: number } = {}
): PageHighlight | undefined {
  const text = normalizeHighlightText(rawText);
  if (text.length < 2) return undefined;
  const createdAt = extra.now ?? Date.now();
  return {
    id: generateHighlightId(createdAt),
    text,
    color,
    createdAt,
    prefix: extra.prefix ? normalizeHighlightText(extra.prefix).slice(-40) : undefined,
    suffix: extra.suffix ? normalizeHighlightText(extra.suffix).slice(0, 40) : undefined,
    heading: extra.heading ? normalizeHighlightText(extra.heading).slice(0, 120) : undefined
  };
}

export function addHighlight(
  list: readonly PageHighlight[],
  candidate: PageHighlight
): { list: PageHighlight[]; added: boolean } {
  const norm = candidate.text.toLowerCase();
  if (list.some((item) => item.text.toLowerCase() === norm)) {
    return { list: [...list], added: false };
  }
  return { list: [...list, candidate], added: true };
}

export function removeHighlight(list: readonly PageHighlight[], id: string): PageHighlight[] {
  return list.filter((item) => item.id !== id);
}

export function undoLastHighlight(list: readonly PageHighlight[]): {
  list: PageHighlight[];
  removed?: PageHighlight;
} {
  if (!list.length) return { list: [] };
  const next = list.slice(0, -1);
  return { list: next, removed: list[list.length - 1] };
}

export function serializeHighlightsMarkdown(
  list: readonly PageHighlight[],
  options: { style: "today" | "note"; title?: string; url?: string } = { style: "today" }
): string {
  if (!list.length) return "";
  if (options.style === "today") {
    return list.map((item) => `"${item.text}"`).join("\n");
  }
  const quotes = list
    .map((item) => {
      const headingNote = item.heading ? `*(${item.heading})*\n` : "";
      return `${headingNote}> ${item.text}`;
    })
    .join("\n\n");
  if (options.title && options.url) {
    return `${quotes}\n\n— [${options.title}](${options.url})`;
  }
  return quotes;
}

/**
 * Safely wraps a DOM Range in a `<mark>` tag. Handles both single-node and multi-node
 * selections without throwing `InvalidStateError` when a range crosses element boundaries.
 */
export function wrapRangeInMark(doc: Document, range: Range, highlight: PageHighlight): HTMLElement[] {
  const marks: HTMLElement[] = [];
  if (range.collapsed) return marks;

  const makeMark = (): HTMLElement => {
    const mark = doc.createElement("mark");
    mark.className = "epizen-clip-mark";
    mark.setAttribute(HIGHLIGHT_MARK_ATTR, highlight.id);
    mark.setAttribute(HIGHLIGHT_COLOR_ATTR, highlight.color);
    mark.title = "Click to remove Epizen highlight";
    return mark;
  };

  if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
    try {
      const mark = makeMark();
      range.surroundContents(mark);
      marks.push(mark);
      return marks;
    } catch {
      // Fall through to text-node walk.
    }
  }

  const root =
    range.commonAncestorContainer.nodeType === 1
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentNode;
  if (!root) return marks;

  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const segments: Array<{ node: Text; start: number; end: number }> = [];
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (
      textNode.nodeValue &&
      textNode.nodeValue.trim().length > 0 &&
      !textNode.parentElement?.closest(`[${HIGHLIGHT_MARK_ATTR}]`) &&
      range.intersectsNode(textNode)
    ) {
      const start = textNode === range.startContainer ? range.startOffset : 0;
      const end = textNode === range.endContainer ? range.endOffset : textNode.nodeValue.length;
      if (end > start) {
        segments.push({ node: textNode, start, end });
      }
    }
    current = walker.nextNode();
  }

  for (const seg of segments) {
    const subRange = doc.createRange();
    subRange.setStart(seg.node, seg.start);
    subRange.setEnd(seg.node, seg.end);
    const mark = makeMark();
    try {
      subRange.surroundContents(mark);
      marks.push(mark);
    } catch {
      // Skip non-wrappable edge fragments.
    }
  }

  return marks;
}

export function unwrapHighlightMarks(doc: Document, highlightId?: string): number {
  const selector = highlightId
    ? `mark[${HIGHLIGHT_MARK_ATTR}="${highlightId.replace(/"/g, "")}"]`
    : `mark[${HIGHLIGHT_MARK_ATTR}]`;
  const marks = Array.from(doc.querySelectorAll(selector));
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
  return marks.length;
}

/**
 * Re-anchors persisted highlights onto matching text nodes inside `doc.body`.
 */
export function reanchorHighlightsInDocument(
  doc: Document,
  highlights: readonly PageHighlight[]
): number {
  if (!doc.body || !highlights.length) return 0;
  let anchored = 0;

  for (const hl of highlights) {
    if (doc.querySelector(`mark[${HIGHLIGHT_MARK_ATTR}="${hl.id}"]`)) {
      anchored += 1;
      continue;
    }
    const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    let node = walker.nextNode();
    while (node) {
      const textNode = node as Text;
      const value = textNode.nodeValue ?? "";
      const idx = value.indexOf(hl.text);
      if (idx >= 0 && !textNode.parentElement?.closest(`[${HIGHLIGHT_MARK_ATTR}]`)) {
        const range = doc.createRange();
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + hl.text.length);
        const marks = wrapRangeInMark(doc, range, hl);
        if (marks.length) {
          anchored += 1;
          break;
        }
      }
      node = walker.nextNode();
    }
  }
  return anchored;
}

export interface EpizenHighlighterAction {
  type: "toggle" | "remove" | "clear" | "status" | "setColor";
  force?: boolean;
  id?: string;
  color?: HighlightColor;
}

export interface EpizenHighlighterController {
  toggle(force?: boolean): Promise<{ active: boolean; count: number }>;
  isActive(): boolean;
  getHighlights(): PageHighlight[];
  removeById(id: string): Promise<PageHighlight[]>;
  clearAll(): Promise<PageHighlight[]>;
  setColor(color: HighlightColor): void;
}

declare global {
  interface Window {
    __epizenClipperHighlighter?: EpizenHighlighterController;
    __epizenHighlighterAction?: EpizenHighlighterAction;
  }
}
