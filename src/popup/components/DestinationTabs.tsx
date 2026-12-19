import type { ClipDestination } from "../../core/types";

interface DestinationTabsProps {
  value: ClipDestination;
  suggested: ClipDestination;
  onChange: (next: ClipDestination) => void;
}

const ITEMS: Array<{ id: ClipDestination; label: string }> = [
  { id: "today", label: "Today" },
  { id: "note", label: "Note" },
  { id: "library", label: "Library" }
];

export function DestinationTabs({ value, suggested, onChange }: DestinationTabsProps) {
  const handleKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = ITEMS[(index + 1) % ITEMS.length]!;
      onChange(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = ITEMS[(index - 1 + ITEMS.length) % ITEMS.length]!;
      onChange(prev.id);
    }
  };

  return (
    <div class="dest-tabs" role="tablist" aria-label="Clip destination">
      {ITEMS.map((item, idx) => {
        const active = value === item.id;
        const isSuggested = suggested === item.id && !active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            class={`dest-tab${active ? " is-active" : ""}`}
            title={isSuggested ? `${item.label} (detected match)` : item.label}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            <span>{item.label}</span>
            {isSuggested && <span class="dest-match-dot" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
