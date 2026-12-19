import { describe, expect, it } from "vitest";
import {
  addHighlight,
  createHighlight,
  HIGHLIGHT_MARK_ATTR,
  reanchorHighlightsInDocument,
  removeHighlight,
  serializeHighlightsMarkdown,
  undoLastHighlight,
  unwrapHighlightMarks,
  wrapRangeInMark
} from "../content/highlighterCore";

describe("highlighterCore state & serialization", () => {
  it("creates, deduplicates, removes, and undoes highlights cleanly", () => {
    const h1 = createHighlight("  Calm interfaces protect attention.  ", "sage", { now: 100 });
    const h2 = createHighlight("Calm interfaces protect attention.", "amber", { now: 200 });
    const h3 = createHighlight("Zero always-on content scripts.", "sky", {
      heading: "Architecture",
      now: 300
    });

    expect(h1).toBeDefined();
    expect(h2).toBeDefined();
    expect(h3).toBeDefined();
    expect(createHighlight(" ", "sage")).toBeUndefined();

    const step1 = addHighlight([], h1!);
    expect(step1.added).toBe(true);
    const step2 = addHighlight(step1.list, h2!);
    expect(step2.added).toBe(false);
    expect(step2.list).toHaveLength(1);

    const step3 = addHighlight(step2.list, h3!);
    expect(step3.list).toHaveLength(2);

    const undone = undoLastHighlight(step3.list);
    expect(undone.removed?.id).toBe(h3!.id);
    expect(undone.list).toHaveLength(1);

    const afterRemove = removeHighlight(step3.list, h1!.id);
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0]?.id).toBe(h3!.id);
  });

  it("serializes highlights for Today prose and full Note Markdown with citations", () => {
    const h1 = createHighlight("First quote.", "sage", { now: 1 })!;
    const h2 = createHighlight("Second quote.", "amber", { heading: "Design", now: 2 })!;

    const todayMd = serializeHighlightsMarkdown([h1, h2], { style: "today" });
    expect(todayMd).toBe("\"First quote.\"\n\"Second quote.\"");

    const noteMd = serializeHighlightsMarkdown([h1, h2], {
      style: "note",
      title: "Calm Systems",
      url: "https://example.com/calm"
    });
    expect(noteMd).toContain("> First quote.");
    expect(noteMd).toContain("*(Design)*\n> Second quote.");
    expect(noteMd).toContain("— [Calm Systems](https://example.com/calm)");
  });

  it("wraps DOM ranges, unwraps marks cleanly, and re-anchors stored highlights", () => {
    const doc = new DOMParser().parseFromString(
      "<!doctype html><html><body><article><p>Local-first notes stay fast and private forever.</p></article></body></html>",
      "text/html"
    );
    const p = doc.querySelector("p")!;
    const textNode = p.firstChild as Text;
    const range = doc.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 17);

    const hl = createHighlight("Local-first notes", "sage", { now: 50 })!;
    const marks = wrapRangeInMark(doc, range, hl);
    expect(marks).toHaveLength(1);
    expect(doc.querySelector(`mark[${HIGHLIGHT_MARK_ATTR}="${hl.id}"]`)?.textContent).toBe(
      "Local-first notes"
    );

    const unwrapped = unwrapHighlightMarks(doc, hl.id);
    expect(unwrapped).toBe(1);
    expect(doc.querySelectorAll(`mark[${HIGHLIGHT_MARK_ATTR}]`)).toHaveLength(0);
    expect(p.textContent).toBe("Local-first notes stay fast and private forever.");

    const anchored = reanchorHighlightsInDocument(doc, [hl]);
    expect(anchored).toBe(1);
    expect(doc.querySelector(`mark[${HIGHLIGHT_MARK_ATTR}="${hl.id}"]`)?.textContent).toBe(
      "Local-first notes"
    );
  });
});
