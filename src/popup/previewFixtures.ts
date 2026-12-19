import type { ExtractedPage } from "../core/types";

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const ARTICLE_COVER = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 190">
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d2825"/>
      <stop offset="55%" stop-color="#161d20"/>
      <stop offset="100%" stop-color="#0f1215"/>
    </linearGradient>
  </defs>
  <rect width="320" height="190" fill="url(#g1)"/>
  <circle cx="242" cy="58" r="78" fill="#8fbcaa" opacity="0.14"/>
  <circle cx="88" cy="148" r="64" fill="#8fa4bc" opacity="0.12"/>
  <path d="M 160 52 A 44 44 0 1 1 122 74" fill="none" stroke="#8fbcaa" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
  <circle cx="160" cy="96" r="5" fill="#e7e5e0" opacity="0.85"/>
</svg>
`);

const VIDEO_THUMB = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
  <defs>
    <linearGradient id="gv" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#222a2e"/>
      <stop offset="100%" stop-color="#121619"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" fill="url(#gv)"/>
  <rect x="20" y="20" width="280" height="140" rx="12" fill="#181d21" stroke="#8fbcaa" stroke-opacity="0.28"/>
  <circle cx="160" cy="90" r="26" fill="#8fbcaa" fill-opacity="0.2" stroke="#8fbcaa" stroke-opacity="0.65"/>
  <polygon points="153,78 175,90 153,102" fill="#e7e5e0"/>
  <rect x="242" y="140" width="48" height="18" rx="4" fill="#0c0f11" fill-opacity="0.86"/>
  <text x="266" y="153" text-anchor="middle" fill="#e7e5e0" font-family="monospace" font-size="11">14:22</text>
</svg>
`);

const BOOK_COVER = svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 240">
  <defs>
    <linearGradient id="gb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#23302b"/>
      <stop offset="100%" stop-color="#14191c"/>
    </linearGradient>
  </defs>
  <rect width="160" height="240" fill="url(#gb)"/>
  <rect x="14" y="16" width="132" height="208" rx="4" fill="none" stroke="#8fbcaa" stroke-opacity="0.35"/>
  <circle cx="80" cy="96" r="30" fill="none" stroke="#8fbcaa" stroke-width="4" opacity="0.78"/>
  <rect x="34" y="152" width="92" height="6" rx="3" fill="#e7e5e0" opacity="0.75"/>
  <rect x="48" y="168" width="64" height="5" rx="2.5" fill="#a6aca9" opacity="0.5"/>
</svg>
`);

export const PREVIEW_FIXTURES: Record<"article" | "youtube" | "book", ExtractedPage> = {
  article: {
    url: "https://essays.meridian.studio/quiet-local-first-reading",
    canonicalUrl: "https://essays.meridian.studio/quiet-local-first-reading",
    domain: "essays.meridian.studio",
    title: "Quiet Local-First Tools and the Architecture of Attention",
    siteName: "Meridian Essays",
    author: "Elena Vance",
    published: "2026-11-18",
    imageUrl: ARTICLE_COVER,
    kind: "article",
    suggestedDestination: "note",
    suggestedTags: ["reading", "local-first", "design"],
    wordCount: 1340,
    readingTimeMinutes: 6,
    excerpt:
      "Fast, calm tools remove chrome between reading and remembering so a thought lands in your daily note before context slips away.",
    contentMarkdown: [
      "## Why Speed Shapes Memory",
      "",
      "When saving an idea takes more than two seconds, most readers postpone it and lose the thread.",
      "",
      "> A clipper should open like a lens, not a control panel.",
      "",
      "## Local Files Outlive Platforms",
      "",
      "Plain Markdown notes with predictable YAML frontmatter stay readable decades from now."
    ].join("\n"),
    highlights: [
      {
        id: "hl-demo-1",
        text: "A clipper should open like a lens, not a control panel.",
        color: "sage",
        createdAt: 1734610000000
      },
      {
        id: "hl-demo-2",
        text: "Plain Markdown notes with predictable YAML frontmatter stay readable decades from now.",
        color: "amber",
        createdAt: 1734610020000
      }
    ]
  },
  youtube: {
    url: "https://www.youtube.com/watch?v=epizenDemo12&t=492s",
    canonicalUrl: "https://www.youtube.com/watch?v=epizenDemo12",
    domain: "youtube.com",
    title: "Designing Tactile Liquid Glass Interfaces on macOS",
    siteName: "YouTube",
    author: "Studio Meridian",
    published: "2026-10-04",
    imageUrl: VIDEO_THUMB,
    kind: "video",
    suggestedDestination: "today",
    suggestedTags: ["youtube", "design", "macos"],
    wordCount: 95,
    readingTimeMinutes: 1,
    excerpt: "How matte charcoal surfaces, 1px hairlines, and optical top rims create calm depth without blur noise.",
    contentMarkdown: "How matte charcoal surfaces, 1px hairlines, and optical top rims create calm depth.",
    video: {
      provider: "youtube",
      videoId: "epizenDemo12",
      channel: "Studio Meridian",
      durationSeconds: 862,
      durationLabel: "14:22",
      currentTimeSeconds: 492,
      currentTimeLabel: "8:12",
      timestampedUrl: "https://www.youtube.com/watch?v=epizenDemo12&t=492s",
      thumbnailUrl: VIDEO_THUMB
    },
    library: {
      kind: "video",
      maker: "Studio Meridian",
      year: "2026",
      genres: ["Design"],
      sourceSite: "YouTube"
    },
    highlights: []
  },
  book: {
    url: "https://www.goodreads.com/book/show/79766.A_Pattern_Language",
    canonicalUrl: "https://www.goodreads.com/book/show/79766.A_Pattern_Language",
    domain: "goodreads.com",
    title: "A Pattern Language: Towns, Buildings, Construction",
    siteName: "Goodreads",
    author: "Christopher Alexander",
    published: "1977-08-25",
    imageUrl: BOOK_COVER,
    kind: "library",
    suggestedDestination: "library",
    suggestedTags: ["book", "architecture"],
    wordCount: 210,
    readingTimeMinutes: 1,
    excerpt: "253 timeless patterns for designing human-scale towns, rooms, and craft tools.",
    contentMarkdown: "253 timeless patterns for designing human-scale towns, rooms, and craft tools.",
    library: {
      kind: "book",
      maker: "Christopher Alexander",
      year: "1977",
      genres: ["Architecture", "Design"],
      sourceSite: "Goodreads"
    },
    highlights: []
  }
};
