import { HIGHLIGHT_PALETTE } from "../../content/highlighterCore";
import type { PageHighlight } from "../../core/types";
import { CloseIcon } from "./Icons";

interface HighlightsBarProps {
  highlights: readonly PageHighlight[];
  selectedText?: string;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function HighlightsBar({
  highlights,
  selectedText,
  onRemove,
  onClearAll
}: HighlightsBarProps) {
  if (highlights.length === 0 && !selectedText) return null;

  return (
    <section class="highlights-panel" aria-label="Captured highlights">
      <div class="highlights-header">
        <span class="highlights-title">
          {highlights.length > 0
            ? `Highlights (${highlights.length})`
            : "Selected passage"}
        </span>
        {highlights.length > 0 && (
          <button type="button" class="text-action" onClick={onClearAll}>
            Clear
          </button>
        )}
      </div>

      <ul class="highlights-list">
        {highlights.length > 0 ? (
          highlights.map((item) => (
            <li key={item.id} class="highlight-item">
              <span
                class="highlight-swatch"
                style={{ background: HIGHLIGHT_PALETTE[item.color].swatch }}
                aria-hidden="true"
              />
              <span class="highlight-text">{item.text}</span>
              <button
                type="button"
                class="highlight-remove"
                aria-label="Remove highlight"
                onClick={() => onRemove(item.id)}
              >
                <CloseIcon size={11} />
              </button>
            </li>
          ))
        ) : (
          <li class="highlight-item">
            <span
              class="highlight-swatch"
              style={{ background: HIGHLIGHT_PALETTE.sage.swatch }}
              aria-hidden="true"
            />
            <span class="highlight-text">{selectedText}</span>
          </li>
        )}
      </ul>
    </section>
  );
}
