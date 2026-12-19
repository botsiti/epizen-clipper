import { buildEpizenCaptureUrl } from "../core/epizenBridge";
import { loadSettings } from "../core/storage";
import type { ExtractedPage } from "../core/types";

const MENU_CLIP_PAGE = "epizen-clip-page";
const MENU_CLIP_SELECTION = "epizen-clip-selection";
const MENU_TOGGLE_HIGHLIGHTER = "epizen-toggle-highlighter";

function isInjectableUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
}

async function setBadgeCount(tabId: number | undefined, count: number): Promise<void> {
  if (tabId === undefined) return;
  try {
    await chrome.action.setBadgeText({
      tabId,
      text: count > 0 ? String(count) : ""
    });
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#8fbcaa" });
      if (typeof chrome.action.setBadgeTextColor === "function") {
        await chrome.action.setBadgeTextColor({ tabId, color: "#0c0f11" });
      }
    }
  } catch {
    // Ignore tabs closed before badge update completes.
  }
}

async function openEpizenDeepLink(deepLinkUrl: string, preferredTabId?: number): Promise<void> {
  if (!deepLinkUrl.startsWith("epizen://capture?") && !deepLinkUrl.startsWith("epizen://clip?")) {
    throw new Error("Refused to open non-epizen deep link.");
  }

  let tabId = preferredTabId;
  if (tabId === undefined) {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = activeTab?.id;
  }

  if (tabId !== undefined) {
    try {
      await chrome.tabs.update(tabId, { url: deepLinkUrl });
      return;
    } catch {
      // Fall through to transient tab creation on restricted tabs.
    }
  }

  const created = await chrome.tabs.create({ url: deepLinkUrl, active: false });
  if (created.id !== undefined) {
    const transientId = created.id;
    setTimeout(() => {
      void chrome.tabs.remove(transientId).catch(() => undefined);
    }, 1500);
  }
}

async function toggleHighlighterOnTab(tabId: number, url?: string): Promise<void> {
  if (!isInjectableUrl(url)) return;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content/highlighter.js"]
  });
  const payload = results[0]?.result as { count?: number } | undefined;
  if (typeof payload?.count === "number") {
    await setBadgeCount(tabId, payload.count);
  }
}

async function quickClipTabToToday(tabId: number, url?: string, selectionOverride?: string): Promise<void> {
  const settings = await loadSettings();
  let title = "";
  let canonicalUrl = url ?? "";
  let textParts: string[] = [];

  if (isInjectableUrl(url)) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content/extractPage.js"]
      });
      const extracted = results[0]?.result as ExtractedPage | undefined;
      if (extracted) {
        title = extracted.title;
        canonicalUrl =
          settings.includeTimestampByDefault && extracted.video?.timestampedUrl
            ? extracted.video.timestampedUrl
            : extracted.canonicalUrl;

        const selection = selectionOverride?.trim() || extracted.selectedText?.trim();
        if (selection) {
          textParts.push(`"${selection}"`);
        } else if (extracted.highlights.length) {
          textParts.push(extracted.highlights.map((h) => `"${h.text}"`).join("\n"));
        }

        const tags = [
          ...(settings.autoTags ? extracted.suggestedTags : []),
          ...settings.defaultTags
        ];
        const unique = [...new Set(tags.map((t) => t.trim().replace(/^#+/, "")).filter(Boolean))];
        if (unique.length) {
          textParts.push(unique.map((t) => `#${t}`).join(" "));
        }
      }
    } catch {
      // Fallback to basic tab metadata when scripting is restricted.
    }
  }

  if (!title) {
    const tab = await chrome.tabs.get(tabId);
    title = tab.title ?? canonicalUrl;
    canonicalUrl = canonicalUrl || tab.url || "";
  }
  if (!textParts.length && selectionOverride?.trim()) {
    textParts = [`"${selectionOverride.trim()}"`];
  }

  const { deepLinkUrl } = buildEpizenCaptureUrl({
    url: canonicalUrl,
    title,
    text: textParts.join("\n\n")
  });
  await openEpizenDeepLink(deepLinkUrl, tabId);
}

function registerContextMenus(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_CLIP_PAGE,
      title: "Send page to Epizen Today",
      contexts: ["page", "link"]
    });
    chrome.contextMenus.create({
      id: MENU_CLIP_SELECTION,
      title: "Send selection to Epizen Today",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: MENU_TOGGLE_HIGHLIGHTER,
      title: "Toggle Epizen Highlighter",
      contexts: ["page"]
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenus();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === MENU_TOGGLE_HIGHLIGHTER) {
    void toggleHighlighterOnTab(tab.id, tab.url);
  } else if (info.menuItemId === MENU_CLIP_SELECTION) {
    void quickClipTabToToday(tab.id, tab.url, info.selectionText);
  } else if (info.menuItemId === MENU_CLIP_PAGE) {
    void quickClipTabToToday(tab.id, info.linkUrl ?? tab.url);
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  let targetTab: chrome.tabs.Tab | undefined = tab;
  if (!targetTab?.id) {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    targetTab = active;
  }
  if (!targetTab?.id) return;

  if (command === "toggle_highlighter") {
    await toggleHighlighterOnTab(targetTab.id, targetTab.url);
  } else if (command === "quick_clip_today") {
    await quickClipTabToToday(targetTab.id, targetTab.url);
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!message || typeof message !== "object") return undefined;
  const msg = message as Record<string, unknown>;

  if (msg.type === "EPIZEN_HIGHLIGHTS_UPDATED") {
    const count = typeof msg.count === "number" ? msg.count : 0;
    const tabId = typeof msg.tabId === "number" ? msg.tabId : sender.tab?.id;
    void setBadgeCount(tabId, count).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "EPIZEN_OPEN_DEEP_LINK" && typeof msg.url === "string") {
    const tabId = typeof msg.tabId === "number" ? msg.tabId : sender.tab?.id;
    void openEpizenDeepLink(msg.url, tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((err: unknown) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
      );
    return true;
  }

  return undefined;
});
