import type { ClipperSettings, PageHighlight } from "./types";

const SETTINGS_KEY = "epizen_clipper_settings_v1";
const HIGHLIGHTS_KEY = "epizen_clipper_highlights_v1";
const MAX_STORED_URLS = 200;

export const DEFAULT_SETTINGS: ClipperSettings = {
  defaultDestination: "today",
  defaultNoteFolder: "",
  autoTags: true,
  defaultTags: [],
  includeTimestampByDefault: false,
  highlightColor: "sage",
  activeTemplateByDestination: {
    today: "daily-capture",
    note: "full-article",
    library: "library-item"
  },
  customTemplates: []
};

interface HighlightStore {
  byUrl: Record<string, { updatedAt: number; items: PageHighlight[] }>;
}

const memoryFallback = new Map<string, unknown>();

function hasChromeStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

async function readKey<T>(key: string): Promise<T | undefined> {
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(key);
    return result[key] as T | undefined;
  }
  return memoryFallback.get(key) as T | undefined;
}

async function writeKey(key: string, value: unknown): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  memoryFallback.set(key, value);
}

export async function loadSettings(): Promise<ClipperSettings> {
  const stored = await readKey<Partial<ClipperSettings>>(SETTINGS_KEY);
  if (!stored) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    activeTemplateByDestination: {
      ...DEFAULT_SETTINGS.activeTemplateByDestination,
      ...(stored.activeTemplateByDestination ?? {})
    },
    defaultTags: Array.isArray(stored.defaultTags) ? stored.defaultTags : [],
    customTemplates: Array.isArray(stored.customTemplates) ? stored.customTemplates : []
  };
}

export async function saveSettings(next: ClipperSettings): Promise<ClipperSettings> {
  await writeKey(SETTINGS_KEY, next);
  return next;
}

export async function loadHighlightsForUrl(canonicalUrl: string): Promise<PageHighlight[]> {
  const store = await readKey<HighlightStore>(HIGHLIGHTS_KEY);
  return store?.byUrl?.[canonicalUrl]?.items ?? [];
}

export async function saveHighlightsForUrl(
  canonicalUrl: string,
  items: PageHighlight[]
): Promise<void> {
  const store: HighlightStore = (await readKey<HighlightStore>(HIGHLIGHTS_KEY)) ?? { byUrl: {} };
  const nextByUrl = { ...store.byUrl };

  if (items.length === 0) {
    delete nextByUrl[canonicalUrl];
  } else {
    nextByUrl[canonicalUrl] = { updatedAt: Date.now(), items };
  }

  // Enforce bounded LRU cache so local storage remains lightweight.
  const entries = Object.entries(nextByUrl);
  if (entries.length > MAX_STORED_URLS) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const trimmed = Object.fromEntries(entries.slice(0, MAX_STORED_URLS));
    await writeKey(HIGHLIGHTS_KEY, { byUrl: trimmed });
    return;
  }

  await writeKey(HIGHLIGHTS_KEY, { byUrl: nextByUrl });
}

export function clearMemoryStorageForTests(): void {
  memoryFallback.clear();
}
