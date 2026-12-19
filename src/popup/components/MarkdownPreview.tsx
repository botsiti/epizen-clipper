import type { EpizenDeepLinkPlan } from "../../core/types";

interface MarkdownPreviewProps {
  plan: EpizenDeepLinkPlan;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

export function MarkdownPreview({ plan }: MarkdownPreviewProps) {
  const fullBytes = new TextEncoder().encode(plan.fullMarkdown).byteLength;

  return (
    <section class="md-preview" aria-label="Markdown output preview">
      <div class="md-preview-head">
        <span>{plan.suggestedFileName}</span>
        <span>
          {plan.needsClipboardHandoff
            ? `${formatBytes(fullBytes)} .md`
            : `epizen://capture · ${formatBytes(plan.bytes.totalDeepLink)} / 24 KB`}
        </span>
      </div>
      <pre class="md-preview-code">{plan.fullMarkdown || "(Link-only capture)"}</pre>
    </section>
  );
}
