import { describe, expect, it } from "vitest";
import {
  buildEpizenCaptureUrl,
  EPIZEN_MAX_TEXT_BYTES,
  EPIZEN_MAX_TITLE_BYTES,
  EPIZEN_MAX_TOTAL_URL_BYTES,
  parseEpizenCaptureUrl,
  planEpizenClip,
  truncateUtf8ToBytes
} from "../core/epizenBridge";
import type { ClipDraft, ExtractedPage } from "../core/types";

describe("epizenBridge — exact parity with botsiti/epiZen quick_entry.rs", () => {
  it("builds valid epizen://capture links matching Epizen's whitelist parser", () => {
    const result = buildEpizenCaptureUrl({
      url: "https://example.org/maps",
      title: "Urban sound maps",
      text: "Worth reading #maps"
    });

    expect(result.truncatedText).toBe(false);
    expect(result.truncatedTitle).toBe(false);
    expect(result.deepLinkUrl).toBe(
      "epizen://capture?url=https%3A%2F%2Fexample.org%2Fmaps&title=Urban%20sound%20maps&text=Worth%20reading%20%23maps"
    );

    const parsed = parseEpizenCaptureUrl(result.deepLinkUrl);
    expect(parsed).toEqual({
      url: "https://example.org/maps",
      title: "Urban sound maps",
      text: "Worth reading #maps"
    });
  });

  it("rejects forbidden params, wrong host, embedded credentials, and bad schemes", () => {
    expect(() => parseEpizenCaptureUrl("epizen://other?text=hi")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?path=/etc/passwd")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?file=/tmp/a.pdf")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?vault=Personal&text=hi")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?url=file:///etc/passwd")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?url=javascript:alert(1)")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture?url=https://user:pass@example.org")).toThrow();
    expect(() => parseEpizenCaptureUrl("epizen://capture")).toThrow();
  });

  it("clamps oversized titles, oversized texts, and multi-byte UTF-8 percent-encoding expansion", () => {
    const hugeTitle = "Ж".repeat(400); // 800 UTF-8 bytes > 512 limit
    const hugeCyrillic = "Спокойный локальный инструмент для заметок. ".repeat(500); // ~38 KB raw, ~100 KB encoded

    const result = buildEpizenCaptureUrl({
      url: "https://example.org/long",
      title: hugeTitle,
      text: hugeCyrillic
    });

    expect(result.truncatedTitle).toBe(true);
    expect(result.truncatedText).toBe(true);
    expect(result.bytes.titleParam).toBeLessThanOrEqual(EPIZEN_MAX_TITLE_BYTES);
    expect(result.bytes.textParam).toBeLessThanOrEqual(EPIZEN_MAX_TEXT_BYTES);
    expect(result.bytes.totalDeepLink).toBeLessThanOrEqual(EPIZEN_MAX_TOTAL_URL_BYTES);

    // Must round-trip through Epizen parser cleanly without broken surrogate pairs
    const parsed = parseEpizenCaptureUrl(result.deepLinkUrl);
    expect(parsed.url).toBe("https://example.org/long");
    expect(parsed.text).toContain("[Full clip copied to clipboard]");
  });

  it("truncates multi-byte emoji without splitting surrogate pairs", () => {
    const text = "🌿🌿🌿🌿🌿"; // 4 bytes each = 20 bytes
    const truncated = truncateUtf8ToBytes(text, 10);
    expect(truncated).toBe("🌿🌿");
  });

  it("plans Today direct capture vs overflow fallback and Note/Library clipboard handoff", () => {
    const page: ExtractedPage = {
      url: "https://www.youtube.com/watch?v=abc12345678&t=95s",
      canonicalUrl: "https://www.youtube.com/watch?v=abc12345678",
      domain: "youtube.com",
      title: "Designing Tactile Glass",
      kind: "video",
      suggestedDestination: "today",
      suggestedTags: ["youtube", "video"],
      wordCount: 50,
      readingTimeMinutes: 1,
      excerpt: "Glass done calmly.",
      contentMarkdown: "Very long essay ".repeat(2000),
      video: {
        provider: "youtube",
        videoId: "abc12345678",
        channel: "Studio Meridian",
        durationLabel: "11:40",
        currentTimeSeconds: 95,
        currentTimeLabel: "1:35",
        timestampedUrl: "https://www.youtube.com/watch?v=abc12345678&t=95s",
        thumbnailUrl: "https://i.ytimg.com/vi/abc12345678/hqdefault.jpg"
      },
      highlights: []
    };

    const todayDraft: ClipDraft = {
      destination: "today",
      title: page.title,
      url: page.canonicalUrl,
      note: "Check specular top rim at 1:35.",
      tags: ["youtube", "design"],
      includeTimestamp: true,
      includeFullContent: false,
      templateId: "video-note",
      libraryKind: "video",
      libraryMaker: "Studio Meridian",
      libraryYear: "2026",
      libraryGenres: "",
      libraryRating: ""
    };

    const directPlan = planEpizenClip(page, todayDraft);
    expect(directPlan.needsClipboardHandoff).toBe(false);
    const parsedDirect = parseEpizenCaptureUrl(directPlan.deepLinkUrl);
    expect(parsedDirect.url).toBe("https://www.youtube.com/watch?v=abc12345678&t=95s");
    expect(parsedDirect.text).toContain("Channel: Studio Meridian (11:40)");

    const overflowPlan = planEpizenClip(page, {
      ...todayDraft,
      note: "Long reflection ".repeat(1800)
    });
    expect(overflowPlan.needsClipboardHandoff).toBe(true);
    expect(overflowPlan.bytes.totalDeepLink).toBeLessThanOrEqual(EPIZEN_MAX_TOTAL_URL_BYTES);
    expect(overflowPlan.fullMarkdown.length).toBeGreaterThan(20000);

    const libraryPlan = planEpizenClip(page, {
      ...todayDraft,
      destination: "library",
      templateId: "library-item"
    });
    expect(libraryPlan.needsClipboardHandoff).toBe(true);
    expect(libraryPlan.fullMarkdown).toContain("Channel: Studio Meridian");
    expect(libraryPlan.suggestedFileName).toBe("Designing Tactile Glass.md");
  });
});
