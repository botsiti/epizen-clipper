import { describe, expect, it } from "vitest";
import {
  buildClipUri,
  buildEpizenCaptureUrl,
  EPIZEN_CLIP_MAX_CONTENT_BYTES,
  EPIZEN_CLIP_MAX_INLINE_BYTES,
  EPIZEN_CLIP_MAX_TITLE_BYTES,
  EPIZEN_CLIP_MAX_URI_BYTES,
  EPIZEN_MAX_TEXT_BYTES,
  EPIZEN_MAX_TITLE_BYTES,
  EPIZEN_MAX_TOTAL_URL_BYTES,
  parseEpizenCaptureUrl,
  parseEpizenClipUrl,
  planEpizenClip,
  sanitizeClipFolder,
  truncateUtf8ToBytes
} from "../core/epizenBridge";
import type { ClipDraft, ExtractedPage, LibraryMediaKind } from "../core/types";
import { utf8ByteLength } from "../core/url";

describe("epizenBridge — epizen://capture parity with quick_entry.rs", () => {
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
    const hugeTitle = "Ж".repeat(400);
    const hugeCyrillic = "Спокойный локальный инструмент для заметок. ".repeat(500);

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

    const parsed = parseEpizenCaptureUrl(result.deepLinkUrl);
    expect(parsed.url).toBe("https://example.org/long");
    expect(parsed.text).toContain("[Full clip copied to clipboard]");
  });

  it("truncates multi-byte emoji without splitting surrogate pairs", () => {
    const text = "🌿🌿🌿🌿🌿";
    const truncated = truncateUtf8ToBytes(text, 10);
    expect(truncated).toBe("🌿🌿");
  });
});

describe("epizenBridge — epizen://clip parity with botsiti/epiZen PR #83 (clip.rs)", () => {
  it("builds inline Note URIs with sanitized optional folder and omits media", () => {
    const res = buildClipUri({
      kind: "note",
      title: "Designing Calm Systems",
      folder: "/Reading/2026/Design/",
      content: "# Designing Calm Systems\n\nQuiet software.",
      url: "https://essays.example.com/calm-systems"
    });

    expect(res.mode).toBe("inline");
    expect(res.deepLinkUrl.startsWith("epizen://clip?")).toBe(true);

    const parsedUrl = new URL(res.deepLinkUrl);
    expect(parsedUrl.searchParams.get("kind")).toBe("note");
    expect(parsedUrl.searchParams.get("media")).toBeNull();
    expect(parsedUrl.searchParams.get("folder")).toBe("Reading/2026/Design");
    expect(parsedUrl.searchParams.get("source")).toBe("inline");
    expect(parsedUrl.searchParams.get("open")).toBe("1");

    const verified = parseEpizenClipUrl(res.deepLinkUrl);
    expect(verified.kind).toBe("note");
    expect(verified.folder).toBe("Reading/2026/Design");
    expect(verified.source).toBe("inline");
    expect(verified.content).toBe("# Designing Calm Systems\n\nQuiet software.\n");
  });

  it("maps every Library media kind accurately and strictly omits folder for Library clips", () => {
    const expected: Array<[LibraryMediaKind, string]> = [
      ["book", "books"],
      ["film", "kino"],
      ["album", "music"],
      ["podcast", "podcasts"],
      ["video", "youtube"]
    ];

    for (const [kind, mediaParam] of expected) {
      const res = buildClipUri({
        kind: "library",
        media: kind,
        folder: "Should/Be/Omitted",
        title: `Sample ${kind}`,
        content: "---\nRating:\n---\n",
        url: "https://example.org/item"
      });

      expect(res.mode).toBe("inline");
      const u = new URL(res.deepLinkUrl);
      expect(u.searchParams.get("kind")).toBe("library");
      expect(u.searchParams.get("media")).toBe(mediaParam);
      expect(u.searchParams.get("folder")).toBeNull();

      const verified = parseEpizenClipUrl(res.deepLinkUrl);
      expect(verified.kind).toBe("library");
      expect(verified.media).toBe(kind);
      expect(verified.folder).toBeUndefined();
    }
  });

  it("sanitizes dangerous folder paths and drops invalid-only folders", () => {
    expect(sanitizeClipFolder("/Reading/../.git/2026\\Notes/CON/Sub")).toBe("Reading/2026/Notes/Sub");
    expect(sanitizeClipFolder("../../.epizen/.")).toBe("");
    expect(sanitizeClipFolder("a/b/c/d/e/f/g/h/i/j")).toBe("a/b/c/d/e/f/g/h");
    expect(utf8ByteLength(sanitizeClipFolder("folder/".repeat(50)))).toBeLessThanOrEqual(240);

    const rootNote = buildClipUri({
      kind: "note",
      title: "Root Note",
      folder: "../../.hidden",
      content: "Body text"
    });
    expect(new URL(rootNote.deepLinkUrl).searchParams.get("folder")).toBeNull();
  });

  it("enforces the 200-byte UTF-8 title boundary cleanly without splitting multi-byte chars", () => {
    const longMultiByteTitle = "🌿 Спокойствие ".repeat(20); // > 200 UTF-8 bytes
    const res = buildClipUri({
      kind: "note",
      title: longMultiByteTitle,
      content: "Short body"
    });

    expect(res.truncatedTitle).toBe(true);
    expect(res.bytes.titleParam).toBeLessThanOrEqual(EPIZEN_CLIP_MAX_TITLE_BYTES);
    expect(parseEpizenClipUrl(res.deepLinkUrl).title).toBe(res.sanitizedTitle);

    const reserved = buildClipUri({
      kind: "note",
      title: "CON",
      content: "Body"
    });
    expect(reserved.sanitizedTitle).toBe("Epizen Clip");
  });

  it("switches from inline to clipboard at exact 24 KiB normalized threshold and omits content", () => {
    // 24575 'a' + '\n' = exact 24576 bytes -> inline
    const fitsInline = buildClipUri({
      kind: "note",
      title: "Boundary Inline",
      content: "a".repeat(EPIZEN_CLIP_MAX_INLINE_BYTES - 1)
    });
    expect(fitsInline.mode).toBe("inline");
    expect(fitsInline.bytes.contentBytes).toBe(EPIZEN_CLIP_MAX_INLINE_BYTES);
    expect(new URL(fitsInline.deepLinkUrl).searchParams.get("source")).toBe("inline");
    expect(new URL(fitsInline.deepLinkUrl).searchParams.get("content")).not.toBeNull();

    // 24576 'a' without '\n' -> normalized 24577 bytes > 24 KiB -> clipboard bridge (content strictly omitted)
    const spillsToClipboard = buildClipUri({
      kind: "note",
      title: "Boundary Clipboard",
      content: "a".repeat(EPIZEN_CLIP_MAX_INLINE_BYTES)
    });
    expect(spillsToClipboard.mode).toBe("clipboard");
    const u = new URL(spillsToClipboard.deepLinkUrl);
    expect(u.searchParams.get("source")).toBe("clipboard");
    expect(u.searchParams.get("content")).toBeNull();
    expect(parseEpizenClipUrl(spillsToClipboard.deepLinkUrl).source).toBe("clipboard");
  });

  it("switches to source=clipboard when percent-encoded URI would exceed 64 KiB even if raw content <= 24 KiB", () => {
    // 11,500 Cyrillic 'Ж' chars = 23,000 raw UTF-8 bytes (<= 24 KiB),
    // but percent-encoded is 69,000 bytes (> 64 KiB URI cap)!
    const cyrillic = "Ж".repeat(11500);
    expect(utf8ByteLength(cyrillic)).toBeLessThan(EPIZEN_CLIP_MAX_INLINE_BYTES);

    const res = buildClipUri({
      kind: "note",
      title: "Encoded Ceiling Test",
      content: cyrillic
    });
    expect(res.mode).toBe("clipboard");
    expect(res.bytes.totalDeepLink).toBeLessThanOrEqual(EPIZEN_CLIP_MAX_URI_BYTES);
    const u = new URL(res.deepLinkUrl);
    expect(u.searchParams.get("source")).toBe("clipboard");
    expect(u.searchParams.get("content")).toBeNull();
  });

  it("falls back cleanly to download-only when content exceeds 512 KiB", () => {
    const atCap = buildClipUri({
      kind: "note",
      title: "At 512 KiB Cap",
      content: "x".repeat(EPIZEN_CLIP_MAX_CONTENT_BYTES - 1)
    });
    expect(atCap.mode).toBe("clipboard");
    expect(atCap.deepLinkUrl.startsWith("epizen://clip?")).toBe(true);

    const overCap = buildClipUri({
      kind: "note",
      title: "Over 512 KiB",
      content: "x".repeat(EPIZEN_CLIP_MAX_CONTENT_BYTES + 16)
    });
    expect(overCap.mode).toBe("download-only");
    expect(overCap.deepLinkUrl).toBe("");
    expect(overCap.overflowReason).toContain("512 KB");
  });

  it("strips embedded URL credentials and omits non-http(s) URLs", () => {
    const credRes = buildClipUri({
      kind: "note",
      title: "Credential Strip",
      content: "Body",
      url: "https://alice:s3cr3t@example.org/docs/page?v=1"
    });
    const u = new URL(credRes.deepLinkUrl);
    expect(u.searchParams.get("url")).toBe("https://example.org/docs/page?v=1");

    const badScheme = buildClipUri({
      kind: "note",
      title: "Bad Scheme",
      content: "Body",
      url: "file:///etc/passwd"
    });
    expect(new URL(badScheme.deepLinkUrl).searchParams.get("url")).toBeNull();
  });

  it("rejects invalid epizen://clip links strictly in parseEpizenClipUrl", () => {
    expect(() =>
      parseEpizenClipUrl("epizen://clip?kind=note&title=Test&source=clipboard&content=hello")
    ).toThrow();
    expect(() =>
      parseEpizenClipUrl("epizen://clip?kind=library&title=Test&source=inline&content=hello")
    ).toThrow();
    expect(() =>
      parseEpizenClipUrl("epizen://clip?kind=library&media=books&folder=Notes&title=Test&source=inline&content=hello")
    ).toThrow();
    expect(() =>
      parseEpizenClipUrl("epizen://clip?kind=note&media=books&title=Test&source=inline&content=hello")
    ).toThrow();
    expect(() =>
      parseEpizenClipUrl("epizen://clip?kind=note&title=Test&source=inline&content=hello&vault=Other")
    ).toThrow();
  });

  it("plans Today via epizen://capture and Note/Library via direct epizen://clip", () => {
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
      contentMarkdown: "## Tactile Glass\n\nQuiet depth without clutter.",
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
      noteFolder: "Clippings",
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

    const directToday = planEpizenClip(page, todayDraft);
    expect(directToday.route).toBe("capture");
    expect(directToday.deliveryMode).toBe("direct");
    expect(directToday.needsClipboardHandoff).toBe(false);
    expect(parseEpizenCaptureUrl(directToday.deepLinkUrl).url).toBe(
      "https://www.youtube.com/watch?v=abc12345678&t=95s"
    );

    const notePlan = planEpizenClip(page, {
      ...todayDraft,
      destination: "note",
      templateId: "full-article"
    });
    expect(notePlan.route).toBe("clip");
    expect(notePlan.deliveryMode).toBe("inline");
    expect(notePlan.needsClipboardHandoff).toBe(false);
    expect(notePlan.modeLabel).toMatch(/^Inline · /);
    const parsedNote = parseEpizenClipUrl(notePlan.deepLinkUrl);
    expect(parsedNote.kind).toBe("note");
    expect(parsedNote.folder).toBe("Clippings");

    const libraryPlan = planEpizenClip(page, {
      ...todayDraft,
      destination: "library",
      templateId: "library-item"
    });
    expect(libraryPlan.route).toBe("clip");
    expect(libraryPlan.deliveryMode).toBe("inline");
    expect(libraryPlan.needsClipboardHandoff).toBe(false);
    const parsedLib = parseEpizenClipUrl(libraryPlan.deepLinkUrl);
    expect(parsedLib.kind).toBe("library");
    expect(parsedLib.media).toBe("video");
    expect(parsedLib.folder).toBeUndefined();
    expect(libraryPlan.fullMarkdown).toContain("Channel: Studio Meridian");
  });
});
