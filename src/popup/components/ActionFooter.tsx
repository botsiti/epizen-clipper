import type { ClipDestination, EpizenDeepLinkPlan } from "../../core/types";
import { CheckIcon, CopyIcon, DownloadIcon } from "./Icons";

interface ActionFooterProps {
  destination: ClipDestination;
  plan: EpizenDeepLinkPlan;
  statusMessage?: string;
  onPrimaryAction: () => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
}

export function ActionFooter({
  destination,
  plan,
  statusMessage,
  onPrimaryAction,
  onCopyMarkdown,
  onDownloadMarkdown
}: ActionFooterProps) {
  const primaryLabel =
    destination === "today" && !plan.needsClipboardHandoff
      ? "Send to Today"
      : "Copy & Open Epizen";

  return (
    <footer class="clipper-footer">
      {statusMessage ? (
        <div class="status-banner" role="status" aria-live="polite">
          <CheckIcon />
          <span>{statusMessage}</span>
        </div>
      ) : (
        plan.overflowReason && <div class="handoff-note">{plan.overflowReason}</div>
      )}

      <div class="footer-actions">
        <button type="button" class="btn-primary" onClick={onPrimaryAction}>
          <span>{primaryLabel}</span>
          <span class="kbd-hint" aria-hidden="true">⌘↵</span>
        </button>

        <button
          type="button"
          class="btn-secondary"
          title="Copy Markdown to clipboard"
          aria-label="Copy Markdown"
          onClick={onCopyMarkdown}
        >
          <CopyIcon />
          <span>Copy</span>
        </button>

        <button
          type="button"
          class="btn-secondary"
          title={`Save ${plan.suggestedFileName}`}
          aria-label="Save Markdown file"
          onClick={onDownloadMarkdown}
        >
          <DownloadIcon />
          <span>.md</span>
        </button>
      </div>
    </footer>
  );
}
