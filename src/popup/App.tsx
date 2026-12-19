import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { planEpizenClip } from "../core/epizenBridge";
import {
  DEFAULT_SETTINGS,
  loadHighlightsForUrl,
  loadSettings,
  saveHighlightsForUrl,
  saveSettings
} from "../core/storage";
import { getAllTemplates } from "../core/templates";
import type {
  ClipDestination,
  ClipDraft,
  ClipperSettings,
  ExtractedPage,
  LibraryMediaKind
} from "../core/types";
import { ActionFooter } from "./components/ActionFooter";
import { DestinationTabs } from "./components/DestinationTabs";
import { Header } from "./components/Header";
import { HighlightsBar } from "./components/HighlightsBar";
import { CloseIcon } from "./components/Icons";
import { LibraryFields } from "./components/LibraryFields";
import { MarkdownPreview } from "./components/MarkdownPreview";
import { PreviewCard } from "./components/PreviewCard";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { PREVIEW_FIXTURES } from "./previewFixtures";

function isExtensionContext(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.tabs?.query) && Boolean(chrome.scripting?.executeScript);
}

function defaultTemplateFor(
  destination: ClipDestination,
  page: ExtractedPage,
  settings: ClipperSettings
): string {
  if (destination === "today") {
    if (page.video) return "video-note";
    if (page.highlights.length > 0 && !page.selectedText) return settings.activeTemplateByDestination.today;
  }
  return settings.activeTemplateByDestination[destination];
}

function buildInitialDraft(page: ExtractedPage, settings: ClipperSettings): ClipDraft {
  const destination: ClipDestination =
    settings.defaultDestination === "auto"
      ? page.suggestedDestination
      : settings.defaultDestination;

  const initialTags = [
    ...(settings.autoTags ? page.suggestedTags : []),
    ...settings.defaultTags
  ];
  const uniqueTags = [...new Set(initialTags.map((t) => t.trim().replace(/^#+/, "")).filter(Boolean))];

  const libraryKind: LibraryMediaKind = page.library?.kind ?? (page.video ? "video" : "book");

  return {
    destination,
    title: page.title,
    url: page.canonicalUrl,
    note: "",
    noteFolder: settings.defaultNoteFolder,
    tags: uniqueTags,
    includeTimestamp: Boolean(settings.includeTimestampByDefault && page.video?.timestampedUrl),
    includeFullContent: destination === "note",
    templateId: defaultTemplateFor(destination, page, settings),
    libraryKind,
    libraryMaker: page.library?.maker ?? page.video?.channel ?? page.author ?? "",
    libraryYear: page.library?.year ?? page.published?.slice(0, 4) ?? "",
    libraryGenres: page.library?.genres.join(", ") ?? "",
    libraryRating: page.library?.rating ?? ""
  };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function downloadMarkdown(fileName: string, content: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type FixtureKey = keyof typeof PREVIEW_FIXTURES;

export function App() {
  const extensionMode = isExtensionContext();
  const params = new URLSearchParams(window.location.search);
  const initialFixture = (params.get("fixture") as FixtureKey | null) ?? "article";
  const cleanPreview = params.get("clean") === "1";

  const [fixtureKey, setFixtureKey] = useState<FixtureKey>(
    initialFixture in PREVIEW_FIXTURES ? initialFixture : "article"
  );
  const [settings, setSettings] = useState<ClipperSettings>(DEFAULT_SETTINGS);
  const [page, setPage] = useState<ExtractedPage>(() => PREVIEW_FIXTURES[fixtureKey]);
  const [draft, setDraft] = useState<ClipDraft>(() => buildInitialDraft(PREVIEW_FIXTURES[fixtureKey], DEFAULT_SETTINGS));
  const [activeTabId, setActiveTabId] = useState<number>();
  const [canHighlight, setCanHighlight] = useState<boolean>(!extensionMode);
  const [highlightActive, setHighlightActive] = useState(false);
  const [showPreview, setShowPreview] = useState(params.get("preview") === "1");
  const [showSettings, setShowSettings] = useState(params.get("settings") === "1");
  const [tagInput, setTagInput] = useState("");
  const [statusMessage, setStatusMessage] = useState<string>();

  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!extensionMode) {
      document.body.classList.add("preview-stage");
      return;
    }

    let cancelled = false;
    void (async () => {
      const loadedSettings = await loadSettings();
      if (cancelled) return;
      setSettings(loadedSettings);

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (cancelled || !tab?.id) return;
      setActiveTabId(tab.id);

      const injectable = Boolean(tab.url && /^https?:\/\//i.test(tab.url));
      setCanHighlight(injectable);

      if (injectable) {
        try {
          const [res] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ["content/extractPage.js"]
          });
          const extracted = res?.result as ExtractedPage | undefined;
          if (!cancelled && extracted) {
            setPage(extracted);
            setDraft(buildInitialDraft(extracted, loadedSettings));

            // Check live highlighter status without toggling it
            const [hlRes] = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              func: () => ({
                active: Boolean(window.__epizenClipperHighlighter?.isActive())
              })
            });
            const hlState = hlRes?.result as { active?: boolean } | undefined;
            if (!cancelled && hlState) setHighlightActive(Boolean(hlState.active));
            return;
          }
        } catch {
          // Restricted page (e.g. Chrome Web Store); fall back to tab metadata.
        }
      }

      const fallbackUrl = tab.url ?? "";
      const storedHighlights = fallbackUrl ? await loadHighlightsForUrl(fallbackUrl) : [];
      const fallbackPage: ExtractedPage = {
        url: fallbackUrl,
        canonicalUrl: fallbackUrl,
        domain: (() => {
          try {
            return new URL(fallbackUrl).hostname.replace(/^www\./, "");
          } catch {
            return "browser";
          }
        })(),
        title: tab.title ?? "Untitled tab",
        faviconUrl: tab.favIconUrl,
        kind: "link",
        suggestedDestination: "today",
        suggestedTags: [],
        wordCount: 0,
        readingTimeMinutes: 0,
        excerpt: "",
        contentMarkdown: "",
        highlights: storedHighlights
      };
      if (!cancelled) {
        setPage(fallbackPage);
        setDraft(buildInitialDraft(fallbackPage, loadedSettings));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [extensionMode]);

  // Support switching fixtures during local Vite dev preview
  const handleSelectFixture = (key: FixtureKey) => {
    setFixtureKey(key);
    const nextPage = PREVIEW_FIXTURES[key];
    setPage(nextPage);
    setDraft(buildInitialDraft(nextPage, settings));
    setStatusMessage(undefined);
  };

  // Allow URL query override for initial destination in preview mode
  useEffect(() => {
    if (extensionMode) return;
    const dest = params.get("dest") as ClipDestination | null;
    if (dest === "today" || dest === "note" || dest === "library") {
      setDraft((prev) => ({
        ...prev,
        destination: dest,
        templateId: defaultTemplateFor(dest, page, settings)
      }));
    }
    const presetNote = params.get("note");
    if (presetNote) {
      setDraft((prev) => ({ ...prev, note: presetNote }));
    }
  }, []);

  const allTemplates = useMemo(
    () => getAllTemplates(settings.customTemplates),
    [settings.customTemplates]
  );

  const destinationTemplates = useMemo(
    () => allTemplates.filter((t) => t.destination === draft.destination),
    [allTemplates, draft.destination]
  );

  const plan = useMemo(
    () => planEpizenClip(page, draft, settings.customTemplates),
    [page, draft, settings.customTemplates]
  );

  const flashStatus = useCallback((message: string) => {
    setStatusMessage(message);
  }, []);

  const handleDestinationChange = useCallback(
    (next: ClipDestination) => {
      setDraft((prev) => ({
        ...prev,
        destination: next,
        includeFullContent: next === "note",
        templateId: defaultTemplateFor(next, page, settings)
      }));
      setStatusMessage(undefined);
    },
    [page, settings]
  );

  const handlePrimaryAction = useCallback(async () => {
    if (plan.deliveryMode === "download-only") {
      await copyText(plan.fullMarkdown);
      downloadMarkdown(plan.suggestedFileName, plan.fullMarkdown);
      flashStatus(`Saved ${plan.suggestedFileName} and copied Markdown`);
      return;
    }

    if (plan.needsClipboardHandoff) {
      await copyText(plan.fullMarkdown);
    }

    if (extensionMode) {
      await chrome.runtime.sendMessage({
        type: "EPIZEN_OPEN_DEEP_LINK",
        url: plan.deepLinkUrl,
        tabId: activeTabId
      });
    } else if (!plan.needsClipboardHandoff) {
      await copyText(plan.deepLinkUrl);
    }

    if (plan.route === "clip") {
      if (plan.deliveryMode === "clipboard") {
        flashStatus("Copied & opened Epizen review");
      } else if (draft.destination === "library") {
        flashStatus("Sent to Epizen Library");
      } else {
        flashStatus("Sent note to Epizen");
      }
      return;
    }

    if (!plan.needsClipboardHandoff) {
      flashStatus("Sent to Epizen Today");
    } else {
      flashStatus("Copied .md and opened Epizen");
    }
  }, [activeTabId, draft.destination, extensionMode, flashStatus, plan]);

  const handleCopyMarkdown = useCallback(async () => {
    await copyText(plan.fullMarkdown || `${draft.title}\n${draft.url}`);
    flashStatus("Copied Markdown");
  }, [draft.title, draft.url, flashStatus, plan.fullMarkdown]);

  const handleDownloadMarkdown = useCallback(() => {
    downloadMarkdown(plan.suggestedFileName, plan.fullMarkdown || `# ${draft.title}\n\n${draft.url}\n`);
    flashStatus(`Saved ${plan.suggestedFileName}`);
  }, [draft.title, draft.url, flashStatus, plan.fullMarkdown, plan.suggestedFileName]);

  const handleToggleHighlight = useCallback(async () => {
    if (!extensionMode) {
      setHighlightActive((prev) => !prev);
      return;
    }
    if (activeTabId === undefined) return;
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      files: ["content/highlighter.js"]
    });
    const state = res?.result as { active?: boolean; count?: number; highlights?: ExtractedPage["highlights"] } | undefined;
    if (state) {
      setHighlightActive(Boolean(state.active));
      if (state.highlights) {
        setPage((prev) => ({ ...prev, highlights: state.highlights! }));
      }
      if (state.active) {
        window.close();
      }
    }
  }, [activeTabId, extensionMode]);

  const handleRemoveHighlight = useCallback(
    async (id: string) => {
      const next = page.highlights.filter((h) => h.id !== id);
      setPage((prev) => ({ ...prev, highlights: next }));
      await saveHighlightsForUrl(page.canonicalUrl, next);
      if (extensionMode && activeTabId !== undefined) {
        await chrome.scripting.executeScript({
          target: { tabId: activeTabId },
          func: (removeId: string) => {
            window.__epizenHighlighterAction = { type: "remove", id: removeId };
          },
          args: [id]
        });
        await chrome.scripting.executeScript({
          target: { tabId: activeTabId },
          files: ["content/highlighter.js"]
        });
      }
    },
    [activeTabId, extensionMode, page.canonicalUrl, page.highlights]
  );

  const handleClearHighlights = useCallback(async () => {
    setPage((prev) => ({ ...prev, highlights: [] }));
    await saveHighlightsForUrl(page.canonicalUrl, []);
    if (extensionMode && activeTabId !== undefined) {
      await chrome.scripting.executeScript({
        target: { tabId: activeTabId },
        func: () => {
          window.__epizenHighlighterAction = { type: "clear" };
        }
      });
      await chrome.scripting.executeScript({
        target: { tabId: activeTabId },
        files: ["content/highlighter.js"]
      });
    }
  }, [activeTabId, extensionMode, page.canonicalUrl]);

  const handleUpdateSettings = useCallback((next: ClipperSettings) => {
    setSettings(next);
    void saveSettings(next);
  }, []);

  const commitTag = useCallback(() => {
    const cleaned = tagInput.trim().replace(/^#+/, "").replace(/\s+/g, "-");
    if (!cleaned) return;
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.includes(cleaned) ? prev.tags : [...prev.tags, cleaned]
    }));
    setTagInput("");
  }, [tagInput]);

  // Global keyboard shortcuts inside the popup
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showSettings) {
          e.preventDefault();
          setShowSettings(false);
          return;
        }
        if (showPreview) {
          e.preventDefault();
          setShowPreview(false);
          return;
        }
        if (extensionMode) {
          window.close();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !showSettings) {
        e.preventDefault();
        void handlePrimaryAction();
        return;
      }

      const target = e.target as HTMLElement | null;
      const inField = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
      );
      if (!inField && !showSettings && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "1") {
          e.preventDefault();
          handleDestinationChange("today");
        } else if (e.key === "2") {
          e.preventDefault();
          handleDestinationChange("note");
        } else if (e.key === "3") {
          e.preventDefault();
          handleDestinationChange("library");
        } else if (e.key === "Enter" && target?.tagName !== "BUTTON") {
          e.preventDefault();
          void handlePrimaryAction();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [extensionMode, handleDestinationChange, handlePrimaryAction, showPreview, showSettings]);

  return (
    <>
      {!extensionMode && !cleanPreview && (
        <div class="preview-switcher" aria-label="Preview page fixture">
          {(["article", "youtube", "book"] as const).map((key) => (
            <button
              key={key}
              type="button"
              class={`preview-switcher-btn${fixtureKey === key ? " is-active" : ""}`}
              onClick={() => handleSelectFixture(key)}
            >
              {key === "article" ? "Article + Highlights" : key === "youtube" ? "YouTube" : "Library Book"}
            </button>
          ))}
        </div>
      )}

      <div class="popup-shell">
        <Header
          highlightActive={highlightActive}
          highlightCount={page.highlights.length}
          showPreview={showPreview}
          showSettings={showSettings}
          canHighlight={canHighlight}
          onToggleHighlight={() => void handleToggleHighlight()}
          onTogglePreview={() => {
            setShowSettings(false);
            setShowPreview((prev) => !prev);
          }}
          onToggleSettings={() => {
            setShowPreview(false);
            setShowSettings((prev) => !prev);
          }}
        />

        {showSettings ? (
          <SettingsDrawer
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onClose={() => setShowSettings(false)}
          />
        ) : (
          <>
            <main class="clipper-body">
              <DestinationTabs
                value={draft.destination}
                suggested={page.suggestedDestination}
                onChange={handleDestinationChange}
              />

              <PreviewCard
                page={page}
                title={draft.title}
                includeTimestamp={draft.includeTimestamp}
                onTitleChange={(title) => setDraft((prev) => ({ ...prev, title }))}
                onToggleTimestamp={() =>
                  setDraft((prev) => ({ ...prev, includeTimestamp: !prev.includeTimestamp }))
                }
                onSubmitPrimary={() => void handlePrimaryAction()}
              />

              {draft.destination === "note" && (
                <label class="field-group">
                  <span class="field-label">Folder</span>
                  <input
                    type="text"
                    class="text-input"
                    value={draft.noteFolder ?? ""}
                    placeholder="Vault root (e.g. Clippings)"
                    onInput={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        noteFolder: (e.target as HTMLInputElement).value
                      }))
                    }
                  />
                </label>
              )}

              {draft.destination === "library" && (
                <LibraryFields
                  kind={draft.libraryKind}
                  maker={draft.libraryMaker}
                  year={draft.libraryYear}
                  genres={draft.libraryGenres}
                  rating={draft.libraryRating}
                  onKindChange={(libraryKind) => setDraft((prev) => ({ ...prev, libraryKind }))}
                  onMakerChange={(libraryMaker) => setDraft((prev) => ({ ...prev, libraryMaker }))}
                  onYearChange={(libraryYear) => setDraft((prev) => ({ ...prev, libraryYear }))}
                  onGenresChange={(libraryGenres) => setDraft((prev) => ({ ...prev, libraryGenres }))}
                  onRatingChange={(libraryRating) => setDraft((prev) => ({ ...prev, libraryRating }))}
                />
              )}

              <HighlightsBar
                highlights={page.highlights}
                selectedText={page.selectedText}
                onRemove={(id) => void handleRemoveHighlight(id)}
                onClearAll={() => void handleClearHighlights()}
              />

              <label class="field-group">
                <span class="field-label">Note</span>
                <textarea
                  ref={noteRef}
                  class="note-textarea"
                  placeholder="Add a note or context…"
                  value={draft.note}
                  onInput={(e) => {
                    setDraft((prev) => ({ ...prev, note: (e.target as HTMLTextAreaElement).value }));
                    setStatusMessage(undefined);
                  }}
                />
              </label>

              <div class="meta-controls">
                <div class="tags-bar" aria-label="Tags">
                  {draft.tags.map((tag) => (
                    <span key={tag} class="tag-chip">
                      <span>#{tag}</span>
                      <button
                        type="button"
                        class="tag-chip-remove"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            tags: prev.tags.filter((t) => t !== tag)
                          }))
                        }
                      >
                        <CloseIcon size={10} />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    class="tag-inline-input"
                    aria-label="Add tag"
                    placeholder={draft.tags.length ? "Add tag…" : "#tag"}
                    value={tagInput}
                    onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "," || e.key === " ") {
                        if (tagInput.trim()) {
                          e.preventDefault();
                          commitTag();
                        }
                      } else if (e.key === "Backspace" && !tagInput && draft.tags.length > 0) {
                        setDraft((prev) => ({ ...prev, tags: prev.tags.slice(0, -1) }));
                      }
                    }}
                    onBlur={commitTag}
                  />
                </div>

                <div class="template-row">
                  <select
                    class="template-select"
                    aria-label="Template"
                    value={draft.templateId}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        templateId: (e.target as HTMLSelectElement).value
                      }))
                    }
                  >
                    {destinationTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>

                  <span class="budget-label">{plan.modeLabel}</span>
                </div>
              </div>

              {showPreview && <MarkdownPreview plan={plan} />}
            </main>

            <ActionFooter
              destination={draft.destination}
              plan={plan}
              statusMessage={statusMessage}
              onPrimaryAction={() => void handlePrimaryAction()}
              onCopyMarkdown={() => void handleCopyMarkdown()}
              onDownloadMarkdown={handleDownloadMarkdown}
            />
          </>
        )}
      </div>
    </>
  );
}
