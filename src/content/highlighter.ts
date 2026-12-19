import { buildEpizenCaptureUrl } from "../core/epizenBridge";
import { loadHighlightsForUrl, loadSettings, saveHighlightsForUrl } from "../core/storage";
import type { HighlightColor, PageHighlight } from "../core/types";
import { canonicalizeUrl } from "../core/url";
import {
  addHighlight,
  createHighlight,
  HIGHLIGHT_COLOR_ATTR,
  HIGHLIGHT_MARK_ATTR,
  HIGHLIGHT_PALETTE,
  reanchorHighlightsInDocument,
  removeHighlight,
  serializeHighlightsMarkdown,
  undoLastHighlight,
  unwrapHighlightMarks,
  wrapRangeInMark,
  type EpizenHighlighterController
} from "./highlighterCore";

const HOST_ID = "epizen-clipper-host";
const STYLE_ID = "epizen-clipper-highlight-styles";
const CLICK_CANDIDATE_SELECTOR = "p, blockquote, li, h2, h3, dd, figcaption";



function getCanonicalPageUrl(): string {
  const canonicalHref = document.querySelector("link[rel=\"canonical\"]")?.getAttribute("href");
  return canonicalizeUrl(window.location.href, canonicalHref);
}

function nearestHeadingFor(node: Node | null): string | undefined {
  let el = node?.nodeType === 1 ? (node as Element) : node?.parentElement ?? null;
  while (el && el !== document.body) {
    let prev = el.previousElementSibling;
    while (prev) {
      if (/^H[1-4]$/.test(prev.tagName)) {
        return prev.textContent?.replace(/\s+/g, " ").trim();
      }
      prev = prev.previousElementSibling;
    }
    el = el.parentElement;
  }
  return undefined;
}

function ensurePageMarkStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    mark.epizen-clip-mark {
      color: inherit;
      border-radius: 3px;
      padding: 0 2px;
      cursor: pointer;
      transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1);
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="sage"] {
      background: ${HIGHLIGHT_PALETTE.sage.bg};
      box-shadow: inset 0 -1px 0 ${HIGHLIGHT_PALETTE.sage.border};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="sage"]:hover {
      background: ${HIGHLIGHT_PALETTE.sage.bgHover};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="amber"] {
      background: ${HIGHLIGHT_PALETTE.amber.bg};
      box-shadow: inset 0 -1px 0 ${HIGHLIGHT_PALETTE.amber.border};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="amber"]:hover {
      background: ${HIGHLIGHT_PALETTE.amber.bgHover};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="sky"] {
      background: ${HIGHLIGHT_PALETTE.sky.bg};
      box-shadow: inset 0 -1px 0 ${HIGHLIGHT_PALETTE.sky.border};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="sky"]:hover {
      background: ${HIGHLIGHT_PALETTE.sky.bgHover};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="rose"] {
      background: ${HIGHLIGHT_PALETTE.rose.bg};
      box-shadow: inset 0 -1px 0 ${HIGHLIGHT_PALETTE.rose.border};
    }
    mark.epizen-clip-mark[${HIGHLIGHT_COLOR_ATTR}="rose"]:hover {
      background: ${HIGHLIGHT_PALETTE.rose.bgHover};
    }
    .epizen-clip-hover-target {
      outline: 1px dashed rgba(143, 188, 170, 0.55) !important;
      outline-offset: 3px !important;
      border-radius: 4px !important;
      cursor: copy !important;
    }
  `;
  (document.head ?? document.documentElement).appendChild(style);
}

function createController(): EpizenHighlighterController {
  let active = false;
  let color: HighlightColor = "sage";
  let highlights: PageHighlight[] = [];
  let hoveredBlock: Element | null = null;
  let hostEl: HTMLDivElement | null = null;
  let shadowRoot: ShadowRoot | null = null;

  const canonicalUrl = getCanonicalPageUrl();

  function notifyBadge(): void {
    try {
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        void chrome.runtime.sendMessage({
          type: "EPIZEN_HIGHLIGHTS_UPDATED",
          count: highlights.length,
          active
        });
      }
    } catch {
      // Ignore if extension context reloaded.
    }
  }

  async function persist(): Promise<void> {
    await saveHighlightsForUrl(canonicalUrl, highlights);
    notifyBadge();
    renderToolbar();
  }

  function clearHover(): void {
    if (hoveredBlock) {
      hoveredBlock.classList.remove("epizen-clip-hover-target");
      hoveredBlock = null;
    }
  }

  function renderToolbar(): void {
    if (!shadowRoot) return;
    const countLabel =
      highlights.length === 0
        ? "Select text or click a passage"
        : `${highlights.length} highlight${highlights.length === 1 ? "" : "s"}`;

    const swatches = (Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[])
      .map((key) => {
        const meta = HIGHLIGHT_PALETTE[key];
        const selected = key === color ? " is-selected" : "";
        return `<button class="swatch${selected}" data-color="${key}" type="button" aria-label="${meta.label} highlight" style="--swatch:${meta.swatch}"></button>`;
      })
      .join("");

    shadowRoot.innerHTML = `
      <style>
        :host {
          all: initial;
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 2147483647;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        }
        .bar {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 10px 8px 14px;
          border-radius: 9999px;
          background: rgba(23, 26, 29, 0.94);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 16px 40px -12px rgba(0, 0, 0, 0.78);
          color: #e7e5e0;
          font-size: 12.5px;
          line-height: 1;
          backdrop-filter: blur(16px) saturate(1.4);
          -webkit-backdrop-filter: blur(16px) saturate(1.4);
        }
        .status {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #e7e5e0;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 9999px;
          background: ${HIGHLIGHT_PALETTE[color].swatch};
        }
        .sep {
          width: 1px;
          height: 16px;
          background: rgba(255, 255, 255, 0.1);
        }
        .swatches {
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }
        .swatch {
          width: 14px;
          height: 14px;
          border-radius: 9999px;
          border: 1.5px solid transparent;
          background: var(--swatch);
          padding: 0;
          cursor: pointer;
          opacity: 0.72;
          transition: transform 120ms cubic-bezier(0.2, 0, 0, 1), opacity 120ms;
        }
        .swatch:hover { opacity: 1; transform: scale(1.1); }
        .swatch.is-selected {
          opacity: 1;
          border-color: #e7e5e0;
        }
        .btn {
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.05);
          color: #a6aca9;
          border-radius: 9999px;
          padding: 5px 10px;
          font: inherit;
          font-size: 12px;
          cursor: pointer;
          transition: color 120ms, background 120ms, border-color 120ms;
        }
        .btn:hover {
          color: #e7e5e0;
          background: rgba(255, 255, 255, 0.1);
          border-color: rgba(255, 255, 255, 0.18);
        }
        .btn:disabled {
          opacity: 0.35;
          cursor: default;
        }
        .btn-primary {
          background: #8fbcaa;
          border-color: #8fbcaa;
          color: #0c0f11;
          font-weight: 600;
        }
        .btn-primary:hover {
          background: #9ec9b8;
          border-color: #9ec9b8;
          color: #0c0f11;
        }
      </style>
      <div class="bar" role="region" aria-label="Epizen Highlighter">
        <span class="status"><span class="dot"></span>${countLabel}</span>
        <span class="sep"></span>
        <span class="swatches">${swatches}</span>
        <span class="sep"></span>
        <button class="btn" data-action="undo" type="button" ${highlights.length === 0 ? "disabled" : ""}>Undo</button>
        <button class="btn btn-primary" data-action="clip" type="button" ${highlights.length === 0 ? "disabled" : ""}>Send to Today</button>
        <button class="btn" data-action="done" type="button">Done</button>
      </div>
    `;

    shadowRoot.querySelectorAll<HTMLButtonElement>(".swatch").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = btn.dataset.color as HighlightColor | undefined;
        if (next && next in HIGHLIGHT_PALETTE) {
          color = next;
          renderToolbar();
        }
      });
    });

    shadowRoot.querySelector("[data-action=\"undo\"]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const { list, removed } = undoLastHighlight(highlights);
      if (!removed) return;
      highlights = list;
      unwrapHighlightMarks(document, removed.id);
      void persist();
    });

    shadowRoot.querySelector("[data-action=\"clip\"]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!highlights.length) return;
      const body = serializeHighlightsMarkdown(highlights, { style: "today" });
      const { deepLinkUrl } = buildEpizenCaptureUrl({
        url: canonicalUrl,
        title: document.title,
        text: `${body}\n\n#highlights`
      });
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        void chrome.runtime.sendMessage({ type: "EPIZEN_OPEN_DEEP_LINK", url: deepLinkUrl });
      } else {
        window.location.href = deepLinkUrl;
      }
      void controller.toggle(false);
    });

    shadowRoot.querySelector("[data-action=\"done\"]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      void controller.toggle(false);
    });
  }

  function mountToolbar(): void {
    if (hostEl) return;
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    shadowRoot = hostEl.attachShadow({ mode: "open" });
    document.documentElement.appendChild(hostEl);
    renderToolbar();
  }

  function unmountToolbar(): void {
    clearHover();
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadowRoot = null;
    }
  }

  function onMouseUp(event: MouseEvent): void {
    if (!active) return;
    if (hostEl && event.composedPath().includes(hostEl)) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const text = selection.toString();
    const created = createHighlight(text, color, {
      heading: nearestHeadingFor(range.startContainer)
    });
    if (!created) return;

    const { list, added } = addHighlight(highlights, created);
    if (!added) {
      selection.removeAllRanges();
      return;
    }

    ensurePageMarkStyles();
    wrapRangeInMark(document, range, created);
    selection.removeAllRanges();
    highlights = list;
    void persist();
  }

  function onMouseMove(event: MouseEvent): void {
    if (!active) return;
    if (hostEl && event.composedPath().includes(hostEl)) {
      clearHover();
      return;
    }
    const target = event.target as Element | null;
    if (!target || target.closest(`mark[${HIGHLIGHT_MARK_ATTR}]`)) {
      clearHover();
      return;
    }
    const block = target.closest(CLICK_CANDIDATE_SELECTOR);
    if (block === hoveredBlock) return;
    clearHover();
    if (block && (block.textContent ?? "").trim().length >= 16) {
      hoveredBlock = block;
      hoveredBlock.classList.add("epizen-clip-hover-target");
    }
  }

  function onClick(event: MouseEvent): void {
    if (!active) return;
    if (hostEl && event.composedPath().includes(hostEl)) return;

    const target = event.target as Element | null;
    const existingMark = target?.closest(`mark[${HIGHLIGHT_MARK_ATTR}]`);
    if (existingMark) {
      event.preventDefault();
      event.stopPropagation();
      const id = existingMark.getAttribute(HIGHLIGHT_MARK_ATTR);
      if (id) {
        highlights = removeHighlight(highlights, id);
        unwrapHighlightMarks(document, id);
        void persist();
      }
      return;
    }

    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    const block = target?.closest(CLICK_CANDIDATE_SELECTOR);
    if (!block) return;
    // Do not hijack link navigation inside a paragraph unless it was hovered with no link click.
    if (target?.closest("a, button, input, textarea, select")) return;

    const text = block.textContent ?? "";
    const created = createHighlight(text, color, {
      heading: nearestHeadingFor(block)
    });
    if (!created) return;

    const { list, added } = addHighlight(highlights, created);
    if (!added) return;

    event.preventDefault();
    event.stopPropagation();
    ensurePageMarkStyles();
    const range = document.createRange();
    range.selectNodeContents(block);
    wrapRangeInMark(document, range, created);
    clearHover();
    highlights = list;
    void persist();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      void controller.toggle(false);
    }
  }

  function attachListeners(): void {
    document.addEventListener("mouseup", onMouseUp, true);
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
  }

  function detachListeners(): void {
    document.removeEventListener("mouseup", onMouseUp, true);
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
  }

  const controller: EpizenHighlighterController = {
    async toggle(force?: boolean) {
      const next = force ?? !active;
      if (next === active) return { active, count: highlights.length };

      if (next) {
        const [settings, saved] = await Promise.all([
          loadSettings(),
          loadHighlightsForUrl(canonicalUrl)
        ]);
        color = settings.highlightColor;
        highlights = saved;
        ensurePageMarkStyles();
        if (highlights.length) {
          reanchorHighlightsInDocument(document, highlights);
        }
        active = true;
        attachListeners();
        mountToolbar();
        notifyBadge();
      } else {
        active = false;
        detachListeners();
        unmountToolbar();
        notifyBadge();
      }
      return { active, count: highlights.length };
    },
    isActive() {
      return active;
    },
    getHighlights() {
      return [...highlights];
    },
    async removeById(id: string) {
      highlights = removeHighlight(highlights, id);
      unwrapHighlightMarks(document, id);
      await persist();
      return [...highlights];
    },
    async clearAll() {
      highlights = [];
      unwrapHighlightMarks(document);
      await persist();
      return [];
    },
    setColor(nextColor: HighlightColor) {
      color = nextColor;
      renderToolbar();
    }
  };

  return controller;
}

export async function run(): Promise<{ active: boolean; count: number; highlights: PageHighlight[] }> {
  if (!window.__epizenClipperHighlighter) {
    window.__epizenClipperHighlighter = createController();
  }
  const ctrl = window.__epizenClipperHighlighter;
  const action = window.__epizenHighlighterAction ?? { type: "toggle" };
  delete window.__epizenHighlighterAction;

  switch (action.type) {
    case "remove":
      if (action.id) await ctrl.removeById(action.id);
      break;
    case "clear":
      await ctrl.clearAll();
      break;
    case "setColor":
      if (action.color) ctrl.setColor(action.color);
      break;
    case "status":
      break;
    case "toggle":
    default:
      await ctrl.toggle(action.force);
      break;
  }

  return {
    active: ctrl.isActive(),
    count: ctrl.getHighlights().length,
    highlights: ctrl.getHighlights()
  };
}

