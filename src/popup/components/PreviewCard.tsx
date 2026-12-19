import { useEffect, useRef, useState } from "preact/hooks";
import { LIBRARY_SPECS } from "../../core/libraryFormatter";
import type { ExtractedPage } from "../../core/types";
import { ClockIcon } from "./Icons";

interface PreviewCardProps {
  page: ExtractedPage;
  title: string;
  includeTimestamp: boolean;
  onTitleChange: (next: string) => void;
  onToggleTimestamp: () => void;
  onSubmitPrimary: () => void;
}

function aspectClassFor(page: ExtractedPage): "aspect-wide" | "aspect-portrait" | "aspect-square" {
  const libKind = page.library?.kind;
  if (libKind === "book" || libKind === "film") return "aspect-portrait";
  if (libKind === "album" || libKind === "podcast") return "aspect-square";
  return "aspect-wide";
}

function metricLabelFor(page: ExtractedPage): string | undefined {
  if (page.video?.durationLabel) return page.video.durationLabel;
  if (page.library && page.kind === "library") {
    const spec = LIBRARY_SPECS[page.library.kind];
    return page.library.year ? `${spec.label} · ${page.library.year}` : spec.label;
  }
  if (page.repo) {
    return [page.repo.language, page.repo.stars ? `${page.repo.stars}★` : ""].filter(Boolean).join(" · ") || "GitHub";
  }
  if (page.readingTimeMinutes > 0) {
    return `${page.readingTimeMinutes} min read`;
  }
  return undefined;
}

export function PreviewCard({
  page,
  title,
  includeTimestamp,
  onTitleChange,
  onToggleTimestamp,
  onSubmitPrimary
}: PreviewCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [favFailed, setFavFailed] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setImgFailed(false);
    setFavFailed(false);
  }, [page.imageUrl, page.faviconUrl]);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 68)}px`;
  }, [title]);

  const metric = metricLabelFor(page);
  const authorLine = page.video?.channel ?? page.author;

  return (
    <section class="preview-card" aria-label="Page preview">
      {page.imageUrl && !imgFailed && (
        <div class={`preview-thumb-wrap ${aspectClassFor(page)}`}>
          <img
            class="preview-thumb"
            src={page.imageUrl}
            alt=""
            loading="eager"
            onError={() => setImgFailed(true)}
          />
        </div>
      )}

      <div class="preview-content">
        <div class="preview-meta-row">
          {page.faviconUrl && !favFailed && (
            <img
              class="preview-favicon"
              src={page.faviconUrl}
              alt=""
              onError={() => setFavFailed(true)}
            />
          )}
          <span class="preview-domain">{page.domain || "Current tab"}</span>
          {metric && <span class="preview-metric">{metric}</span>}
        </div>

        <textarea
          ref={titleRef}
          class="preview-title-input"
          rows={2}
          aria-label="Clip title"
          value={title}
          onInput={(e) => onTitleChange((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmitPrimary();
            }
          }}
        />

        {(authorLine || page.video?.currentTimeLabel) && (
          <div class="preview-subrow">
            {authorLine && <span class="preview-author">{authorLine}</span>}
            {page.video?.currentTimeLabel && page.video.timestampedUrl && (
              <button
                type="button"
                class={`timestamp-pill${includeTimestamp ? " is-active" : ""}`}
                aria-pressed={includeTimestamp}
                onClick={onToggleTimestamp}
              >
                <ClockIcon />
                <span>{includeTimestamp ? `At ${page.video.currentTimeLabel}` : `Link ${page.video.currentTimeLabel}`}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
