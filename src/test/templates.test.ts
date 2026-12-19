import { describe, expect, it } from "vitest";
import {
  clearMemoryStorageForTests,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings
} from "../core/storage";
import {
  buildTemplateContext,
  exportTemplatesJson,
  findTemplateById,
  importTemplatesJson,
  renderTemplate
} from "../core/templates";
import type { ClipDraft, ExtractedPage } from "../core/types";

const samplePage: ExtractedPage = {
  url: "https://essays.example.com/calm-systems",
  canonicalUrl: "https://essays.example.com/calm-systems",
  domain: "essays.example.com",
  title: "Designing Calm Systems",
  author: "Elena Vance",
  published: "2026-11-02",
  imageUrl: "https://essays.example.com/hero.jpg",
  kind: "article",
  suggestedDestination: "note",
  suggestedTags: ["reading", "design"],
  wordCount: 840,
  readingTimeMinutes: 4,
  excerpt: "Quiet tools protect attention.",
  contentMarkdown: "## Quiet Surfaces\n\nQuiet tools protect attention.",
  highlights: [
    { id: "h1", text: "Quiet tools protect attention.", color: "sage", createdAt: 1000 }
  ]
};

const baseDraft: ClipDraft = {
  destination: "today",
  title: "Designing Calm Systems",
  url: "https://essays.example.com/calm-systems",
  note: "Revisit the spacing scale.",
  tags: ["reading", "ui"],
  includeTimestamp: false,
  includeFullContent: false,
  templateId: "daily-capture",
  libraryKind: "book",
  libraryMaker: "",
  libraryYear: "",
  libraryGenres: "",
  libraryRating: ""
};

describe("templates engine and persistence", () => {
  it("renders built-in Today and Full Article templates with conditional cleanup", () => {
    const fixedNow = new Date(2026, 11, 19, 10, 0, 0);

    const todayCtx = buildTemplateContext(samplePage, baseDraft, fixedNow);
    const todayRendered = renderTemplate(findTemplateById("daily-capture", []).body, todayCtx);
    expect(todayRendered).toBe(
      [
        "Revisit the spacing scale.",
        "",
        "\"Quiet tools protect attention.\"",
        "",
        "#reading #ui"
      ].join("\n")
    );

    const noteDraft: ClipDraft = {
      ...baseDraft,
      destination: "note",
      templateId: "full-article"
    };
    const noteCtx = buildTemplateContext(samplePage, noteDraft, fixedNow);
    const noteRendered = renderTemplate(findTemplateById("full-article", []).body, noteCtx);
    expect(noteRendered).toContain("title: \"Designing Calm Systems\"");
    expect(noteRendered).toContain("author: \"Elena Vance\"");
    expect(noteRendered).toContain("clipped: 2026-12-19");
    expect(noteRendered).toContain("## Highlights\n\n> Quiet tools protect attention.");
    expect(noteRendered).toContain("## Quiet Surfaces");
  });

  it("exports, validates, imports, and persists custom templates", async () => {
    clearMemoryStorageForTests();
    const custom = [
      {
        id: "research-card",
        name: "Research Card",
        destination: "today" as const,
        body: "{{title}} ({{domain}}) — {{note}} {{tags}}"
      }
    ];

    const json = exportTemplatesJson(custom);
    const imported = importTemplatesJson(json);
    expect(imported).toHaveLength(1);
    expect(imported[0]?.name).toBe("Research Card");

    await saveSettings({ ...DEFAULT_SETTINGS, customTemplates: imported });
    const reloaded = await loadSettings();
    expect(reloaded.customTemplates).toHaveLength(1);
    expect(findTemplateById("research-card", reloaded.customTemplates).body).toContain("{{domain}}");

    expect(() => importTemplatesJson("{bad json")).toThrow();
    expect(() => importTemplatesJson(JSON.stringify({ templates: [{ id: "x" }] }))).toThrow();
  });
});
