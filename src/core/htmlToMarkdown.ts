import { resolveAbsoluteUrl } from "./url";

interface ConvertContext {
  baseUrl: string;
  listDepth: number;
  inCode: boolean;
}

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "SVG",
  "CANVAS",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "BUTTON",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "FORM"
]);

function collapseInlineWhitespace(text: string): string {
  return text.replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ");
}

function detectCodeLanguage(pre: Element, code: Element | null): string {
  const candidates = [
    code?.getAttribute("data-lang"),
    code?.getAttribute("data-language"),
    pre.getAttribute("data-lang"),
    pre.getAttribute("data-language"),
    code?.className,
    pre.className
  ];
  for (const raw of candidates) {
    if (!raw || typeof raw !== "string") continue;
    const explicit = /^(?:language|lang|highlight-source)-([a-z0-9_+#.-]+)/i.exec(raw.trim());
    if (explicit?.[1]) return explicit[1].toLowerCase();
    const tokenMatch = /(?:^|\s)(?:language|lang|highlight-source|brush:)-?([a-z0-9_+#.-]+)/i.exec(raw);
    if (tokenMatch?.[1]) return tokenMatch[1].toLowerCase();
    if (/^[a-z][a-z0-9_+#-]{0,16}$/i.test(raw.trim()) && !/^(hljs|code|pre|prettyprint|notranslate)$/i.test(raw.trim())) {
      return raw.trim().toLowerCase();
    }
  }
  return "";
}

function fenceFor(codeText: string): string {
  const matches = codeText.match(/`{3,}/g);
  if (!matches) return "```";
  const maxLen = Math.max(...matches.map((m) => m.length));
  return "`".repeat(maxLen + 1);
}

function renderInlineCode(raw: string): string {
  const cleaned = raw.replace(/\r?\n/g, " ");
  if (!cleaned) return "";
  const ticks = cleaned.match(/`+/g);
  const wrap = ticks ? "`".repeat(Math.max(...ticks.map((t) => t.length)) + 1) : "`";
  const needsSpace = cleaned.startsWith("`") || cleaned.endsWith("`");
  return needsSpace ? `${wrap} ${cleaned} ${wrap}` : `${wrap}${cleaned}${wrap}`;
}

function renderChildren(node: Node, ctx: ConvertContext): string {
  let out = "";
  for (const child of Array.from(node.childNodes)) {
    out += convertNode(child, ctx);
  }
  return out;
}

function cleanHeadingText(raw: string): string {
  return raw
    .replace(/\s*[¶#§]\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function renderTable(table: Element, ctx: ConvertContext): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  if (!rows.length) return "";

  const matrix: string[][] = [];
  for (const row of rows) {
    const cells = Array.from(row.children).filter(
      (cell) => cell.tagName === "TH" || cell.tagName === "TD"
    );
    if (!cells.length) continue;
    matrix.push(
      cells.map((cell) =>
        renderChildren(cell, ctx)
          .replace(/\r?\n+/g, " ")
          .replace(/\|/g, "\\|")
          .replace(/\s+/g, " ")
          .trim()
      )
    );
  }
  if (!matrix.length) return "";

  const cols = Math.max(...matrix.map((row) => row.length));
  if (cols === 0) return "";

  const normalized = matrix.map((row) => {
    const padded = [...row];
    while (padded.length < cols) padded.push("");
    return padded;
  });

  const header = normalized[0]!;
  const separator = Array.from({ length: cols }, () => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...normalized.slice(1).map((row) => `| ${row.join(" | ")} |`)
  ];
  return `\n\n${lines.join("\n")}\n\n`;
}

function renderList(listEl: Element, ordered: boolean, ctx: ConvertContext): string {
  const indent = "  ".repeat(ctx.listDepth);
  const startAttr = ordered ? Number(listEl.getAttribute("start") ?? "1") : 1;
  const startIndex = Number.isFinite(startAttr) && startAttr > 0 ? Math.floor(startAttr) : 1;

  const items = Array.from(listEl.children).filter((child) => child.tagName === "LI");
  if (!items.length) return "";

  const lines: string[] = [];
  items.forEach((li, index) => {
    const checkbox = li.querySelector(":scope > input[type=\"checkbox\"], :scope > p > input[type=\"checkbox\"]") as HTMLInputElement | null;
    const prefix = ordered
      ? `${startIndex + index}. `
      : checkbox
        ? checkbox.checked
          ? "- [x] "
          : "- [ ] "
        : "- ";

    let itemText = "";
    const nestedBlocks: string[] = [];

    for (const child of Array.from(li.childNodes)) {
      if (child.nodeType === 1) {
        const el = child as Element;
        if (el.tagName === "UL" || el.tagName === "OL") {
          const nested = renderList(el, el.tagName === "OL", {
            ...ctx,
            listDepth: ctx.listDepth + 1
          }).trimEnd();
          if (nested) nestedBlocks.push(nested);
          continue;
        }
      }
      itemText += convertNode(child, { ...ctx, listDepth: ctx.listDepth + 1 });
    }

    const cleanedItem = itemText
      .replace(/^\n+|\n+$/g, "")
      .replace(/\n{2,}/g, `\n${indent}  `)
      .trim();

    if (cleanedItem || nestedBlocks.length) {
      const firstLine = `${indent}${prefix}${cleanedItem}`.trimEnd();
      lines.push(firstLine);
      for (const nested of nestedBlocks) {
        lines.push(nested.replace(/^\n+/, ""));
      }
    }
  });

  if (!lines.length) return "";
  return ctx.listDepth === 0 ? `\n\n${lines.join("\n")}\n\n` : `\n${lines.join("\n")}`;
}

function convertNode(node: Node, ctx: ConvertContext): string {
  if (node.nodeType === 3) {
    const text = node.textContent ?? "";
    return ctx.inCode ? text : collapseInlineWhitespace(text);
  }
  if (node.nodeType !== 1) return "";

  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (SKIP_TAGS.has(tag)) return "";
  if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("hidden")) return "";

  switch (tag) {
    case "H1":
    case "H2":
    case "H3":
    case "H4":
    case "H5":
    case "H6": {
      const level = Number(tag.slice(1));
      const text = cleanHeadingText(renderChildren(el, ctx));
      if (!text) return "";
      return `\n\n${"#".repeat(level)} ${text}\n\n`;
    }

    case "P": {
      const text = renderChildren(el, ctx).trim();
      return text ? `\n\n${text}\n\n` : "";
    }

    case "BR":
      return "\n";

    case "HR":
      return "\n\n---\n\n";

    case "STRONG":
    case "B": {
      const text = renderChildren(el, ctx).trim();
      return text ? `**${text}**` : "";
    }

    case "EM":
    case "I": {
      const text = renderChildren(el, ctx).trim();
      return text ? `*${text}*` : "";
    }

    case "DEL":
    case "S":
    case "STRIKE": {
      const text = renderChildren(el, ctx).trim();
      return text ? `~~${text}~~` : "";
    }

    case "CODE": {
      if (el.parentElement?.tagName.toUpperCase() === "PRE") {
        return el.textContent ?? "";
      }
      return renderInlineCode(el.textContent ?? "");
    }

    case "PRE": {
      const codeEl = el.querySelector("code");
      const lang = detectCodeLanguage(el, codeEl);
      const rawCode = (codeEl?.textContent ?? el.textContent ?? "").replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
      if (!rawCode) return "";
      const fence = fenceFor(rawCode);
      return `\n\n${fence}${lang}\n${rawCode}\n${fence}\n\n`;
    }

    case "BLOCKQUOTE": {
      const inner = renderChildren(el, ctx)
        .replace(/^\n+|\n+$/g, "")
        .replace(/\n{3,}/g, "\n\n");
      if (!inner) return "";
      const quoted = inner
        .split("\n")
        .map((line) => (line.trim() ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n${quoted}\n\n`;
    }

    case "UL":
      return renderList(el, false, ctx);

    case "OL":
      return renderList(el, true, ctx);

    case "TABLE":
      return renderTable(el, ctx);

    case "A": {
      const href = el.getAttribute("href");
      const label = renderChildren(el, ctx).replace(/\s+/g, " ").trim();
      const absUrl = resolveAbsoluteUrl(href, ctx.baseUrl);
      if (!absUrl) return label;
      if (!label) return "";
      if (label === absUrl) return absUrl;
      return `[${label}](${absUrl})`;
    }

    case "IMG": {
      const src =
        el.getAttribute("src") ??
        el.getAttribute("data-src") ??
        el.getAttribute("data-original");
      const absSrc = resolveAbsoluteUrl(src, ctx.baseUrl);
      if (!absSrc) return "";
      const alt = (el.getAttribute("alt") ?? "").replace(/\s+/g, " ").replace(/[[\]]/g, "").trim();
      return `![${alt}](${absSrc})`;
    }

    case "FIGURE": {
      const img = el.querySelector("img");
      const caption = el.querySelector("figcaption")?.textContent?.replace(/\s+/g, " ").trim();
      const renderedImg = img ? convertNode(img, ctx) : renderChildren(el, ctx).trim();
      if (!renderedImg && !caption) return "";
      if (renderedImg && caption) return `\n\n${renderedImg}\n*${caption}*\n\n`;
      return `\n\n${renderedImg || caption}\n\n`;
    }

    case "FIGCAPTION":
      return "";

    case "DIV":
    case "SECTION":
    case "ARTICLE":
    case "MAIN":
    case "HEADER":
    case "ASIDE": {
      const inner = renderChildren(el, ctx);
      if (!inner.trim()) return "";
      return `\n\n${inner.trim()}\n\n`;
    }

    default:
      return renderChildren(el, ctx);
  }
}

export function htmlElementToMarkdown(root: Element, baseUrl: string): string {
  const raw = convertNode(root, { baseUrl, listDepth: 0, inCode: false });
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
