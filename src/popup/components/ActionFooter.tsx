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

function primaryLabelFor(destination: ClipDestination, plan: EpizenDeepLinkPlan): string {
  if (plan.deliveryMode === "download-only") {
    return "Download .md & Copy";
  }
  if (destination === "note") {
    return "Send to Note";
  }
  if (destination === "library") {
    return "Send to Library";
  }
  return plan.needsClipboardHandoff ? "Copy & Open Epizen" : "Send to Today";
}

export function ActionFooter({
  destination,
  plan,
  statusMessage,
  onPrimaryAction,
  onCopyMarkdown,
  onDownloadMarkdown
}: ActionFooterProps) {
  const primaryLabel = primaryLabelFor(destination, plan);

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
