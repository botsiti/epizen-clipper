import { LIBRARY_SPECS, suggestLibraryFolder } from "../../core/libraryFormatter";
import type { LibraryMediaKind } from "../../core/types";

interface LibraryFieldsProps {
  kind: LibraryMediaKind;
  maker: string;
  year: string;
  genres: string;
  rating: string;
  onKindChange: (kind: LibraryMediaKind) => void;
  onMakerChange: (value: string) => void;
  onYearChange: (value: string) => void;
  onGenresChange: (value: string) => void;
  onRatingChange: (value: string) => void;
}

const KINDS: LibraryMediaKind[] = ["book", "film", "album", "podcast", "video"];

export function LibraryFields({
  kind,
  maker,
  year,
  genres,
  rating,
  onKindChange,
  onMakerChange,
  onYearChange,
  onGenresChange,
  onRatingChange
}: LibraryFieldsProps) {
  const spec = LIBRARY_SPECS[kind];

  return (
    <section class="library-panel" aria-label="Library properties">
      <div class="library-kind-row">
        <div class="library-kind-pills" role="group" aria-label="Media kind">
          {KINDS.map((item) => (
            <button
              key={item}
              type="button"
              class={`kind-pill${kind === item ? " is-active" : ""}`}
              aria-pressed={kind === item}
              onClick={() => onKindChange(item)}
            >
              {LIBRARY_SPECS[item].label}
            </button>
          ))}
        </div>
        <span class="library-folder-path">{suggestLibraryFolder(kind)}/</span>
      </div>

      <div class="library-grid">
        <label class="field-group">
          <span class="field-label">{spec.makerLabel}</span>
          <input
            type="text"
            class="text-input"
            value={maker}
            placeholder={spec.makerLabel}
            onInput={(e) => onMakerChange((e.target as HTMLInputElement).value)}
          />
        </label>

        <label class="field-group">
          <span class="field-label">Year</span>
          <input
            type="text"
            class="text-input"
            inputMode="numeric"
            maxLength={4}
            value={year}
            placeholder="2026"
            onInput={(e) => onYearChange((e.target as HTMLInputElement).value)}
          />
        </label>

        <label class="field-group">
          <span class="field-label">Rating</span>
          <input
            type="text"
            class="text-input"
            inputMode="numeric"
            maxLength={3}
            value={rating}
            placeholder="0–100"
            onInput={(e) => onRatingChange((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>

      {spec.keys.genre && (
        <label class="field-group">
          <span class="field-label">Genres</span>
          <input
            type="text"
            class="text-input"
            value={genres}
            placeholder="Architecture, Design"
            onInput={(e) => onGenresChange((e.target as HTMLInputElement).value)}
          />
        </label>
      )}
    </section>
  );
}
