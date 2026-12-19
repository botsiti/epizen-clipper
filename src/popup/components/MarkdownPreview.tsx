import { formatByteSize } from "../../core/epizenBridge";
import type { EpizenDeepLinkPlan } from "../../core/types";

interface MarkdownPreviewProps {
  plan: EpizenDeepLinkPlan;
}

function routeMetaFor(plan: EpizenDeepLinkPlan): string {
  if (plan.route === "download-only") {
    return `Download .md · ${formatByteSize(plan.bytes.contentBytes)}`;
  }
  if (plan.route === "clip") {
    return `epizen://clip (${plan.deliveryMode}) · ${formatByteSize(plan.bytes.contentBytes)}`;
  }
  if (plan.needsClipboardHandoff) {
    return `epizen://capture + clipboard · ${formatByteSize(plan.bytes.contentBytes)}`;
  }
  return `epizen://capture · ${formatByteSize(plan.bytes.totalDeepLink)} / 24 KB`;
}

export function MarkdownPreview({ plan }: MarkdownPreviewProps) {
  return (
    <section class="md-preview" aria-label="Markdown output preview">
      <div class="md-preview-head">
        <span>{plan.suggestedFileName}</span>
        <span>{routeMetaFor(plan)}</span>
      </div>
      <pre class="md-preview-code">{plan.fullMarkdown || "(Link-only capture)"}</pre>
    </section>
  );
}
