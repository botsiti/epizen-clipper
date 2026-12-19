import { describe, expect, it } from "vitest";
import { htmlElementToMarkdown } from "../core/htmlToMarkdown";

function parseBody(html: string): Element {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  return doc.body;
}

describe("htmlElementToMarkdown", () => {
  it("converts headings, emphasis, inline code, links, and strips heading anchors", () => {
    const body = parseBody(`
      <h2>Calm Interfaces <a href="#calm">¶</a></h2>
      <p>Use <strong>matte surfaces</strong>, <em>quiet hairlines</em>, and <code>--accent</code> tokens from <a href="/design">Design Docs</a>.</p>
    `);

    const md = htmlElementToMarkdown(body, "https://epizen.app/posts/ui");
    expect(md).toBe(
      [
        "## Calm Interfaces",
        "",
        "Use **matte surfaces**, *quiet hairlines*, and `--accent` tokens from [Design Docs](https://epizen.app/design)."
      ].join("\n")
    );
  });

  it("preserves fenced code language tags and upgrades fences when code contains backticks", () => {
    const body = parseBody(`
      <pre><code class="language-typescript">const x = \`hello\`;\nconsole.log(x);</code></pre>
      <pre data-lang="markdown"><code>\`\`\`js\nconst a = 1;\n\`\`\`</code></pre>
    `);

    const md = htmlElementToMarkdown(body, "https://example.com");
    expect(md).toContain("```typescript\nconst x = `hello`;\nconsole.log(x);\n```");
    expect(md).toContain("````markdown\n```js\nconst a = 1;\n```\n````");
  });

  it("renders nested lists, ordered lists with start attribute, and task lists", () => {
    const body = parseBody(`
      <ul>
        <li><input type="checkbox" checked /> Ship extractor</li>
        <li><input type="checkbox" /> Polish popup
          <ul>
            <li>Check keyboard focus</li>
          </ul>
        </li>
      </ul>
      <ol start="3">
        <li>Third step</li>
        <li>Fourth step</li>
      </ol>
    `);

    const md = htmlElementToMarkdown(body, "https://example.com");
    expect(md).toContain("- [x] Ship extractor\n- [ ] Polish popup\n  - Check keyboard focus");
    expect(md).toContain("3. Third step\n4. Fourth step");
  });

  it("converts HTML tables into clean GFM pipe tables and escapes cell pipes", () => {
    const body = parseBody(`
      <table>
        <thead>
          <tr><th>Target</th><th>Notes</th></tr>
        </thead>
        <tbody>
          <tr><td>Chrome</td><td>MV3 | Service Worker</td></tr>
          <tr><td>Firefox</td><td>MV3 | Background Scripts</td></tr>
        </tbody>
      </table>
    `);

    const md = htmlElementToMarkdown(body, "https://example.com");
    expect(md).toBe(
      [
        "| Target | Notes |",
        "| --- | --- |",
        "| Chrome | MV3 \\| Service Worker |",
        "| Firefox | MV3 \\| Background Scripts |"
      ].join("\n")
    );
  });

  it("renders blockquotes, figures with captions, and drops unsafe links and scripts", () => {
    const body = parseBody(`
      <script>alert("noise")</script>
      <blockquote><p>The note is the subject.</p></blockquote>
      <figure>
        <img src="/img/diagram.png" alt="Architecture" />
        <figcaption>Zero always-on content scripts</figcaption>
      </figure>
      <p><a href="javascript:alert(1)">Safe text only</a></p>
    `);

    const md = htmlElementToMarkdown(body, "https://epizen.app/clipper");
    expect(md).toContain("> The note is the subject.");
    expect(md).toContain("![Architecture](https://epizen.app/img/diagram.png)\n*Zero always-on content scripts*");
    expect(md).toContain("Safe text only");
    expect(md).not.toContain("javascript:");
    expect(md).not.toContain("alert");
  });
});
