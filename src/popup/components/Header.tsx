import { BrandMark, CodePreviewIcon, HighlightIcon, SettingsIcon } from "./Icons";

interface HeaderProps {
  highlightActive: boolean;
  highlightCount: number;
  showPreview: boolean;
  showSettings: boolean;
  canHighlight: boolean;
  onToggleHighlight: () => void;
  onTogglePreview: () => void;
  onToggleSettings: () => void;
}

export function Header({
  highlightActive,
  highlightCount,
  showPreview,
  showSettings,
  canHighlight,
  onToggleHighlight,
  onTogglePreview,
  onToggleSettings
}: HeaderProps) {
  return (
    <header class="clipper-header">
      <div class="brand-group">
        <BrandMark />
        <span class="brand-name">Epizen Clipper</span>
      </div>

      <div class="header-actions">
        {canHighlight && (
          <button
            type="button"
            class={`icon-btn${highlightActive ? " is-active" : ""}`}
            aria-label={highlightActive ? "Stop highlighting page" : "Highlight passages on page"}
            aria-pressed={highlightActive}
            title="Highlight page (Alt+Shift+H)"
            onClick={onToggleHighlight}
          >
            <HighlightIcon />
            {highlightCount > 0 && <span class="icon-btn-count">{highlightCount}</span>}
          </button>
        )}

        <button
          type="button"
          class={`icon-btn${showPreview ? " is-active" : ""}`}
          aria-label="Preview Markdown output"
          aria-pressed={showPreview}
          title="Preview Markdown"
          onClick={onTogglePreview}
        >
          <CodePreviewIcon />
        </button>

        <button
          type="button"
          class={`icon-btn${showSettings ? " is-active" : ""}`}
          aria-label="Open clipper settings"
          aria-pressed={showSettings}
          title="Settings"
          onClick={onToggleSettings}
        >
          <SettingsIcon />
        </button>
      </div>
    </header>
  );
}
