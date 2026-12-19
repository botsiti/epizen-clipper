export type PageKind = "article" | "video" | "library" | "repo" | "link";

export type ClipDestination = "today" | "note" | "library";

export type LibraryMediaKind = "book" | "film" | "album" | "podcast" | "video";

export type HighlightColor = "sage" | "amber" | "sky" | "rose";

export interface VideoMeta {
  provider: "youtube" | "vimeo" | "video";
  videoId?: string;
  channel?: string;
  durationSeconds?: number;
  durationLabel?: string;
  currentTimeSeconds?: number;
  currentTimeLabel?: string;
  timestampedUrl?: string;
  thumbnailUrl?: string;
}

export interface LibraryMeta {
  kind: LibraryMediaKind;
  maker?: string;
  year?: string;
  genres: string[];
  rating?: string;
  tracks?: string[];
  sourceSite?: string;
}

export interface RepoMeta {
  owner: string;
  name: string;
  kind: "repo" | "issue" | "pull" | "discussion";
  number?: string;
  language?: string;
  stars?: string;
}

export interface PageHighlight {
  id: string;
  text: string;
  color: HighlightColor;
  createdAt: number;
  /** Optional short surrounding context for stable re-anchoring. */
  prefix?: string;
  suffix?: string;
  /** Optional heading or section anchor on the page. */
  heading?: string;
}

export interface ExtractedPage {
  url: string;
  canonicalUrl: string;
  domain: string;
  title: string;
  siteName?: string;
  description?: string;
  author?: string;
  published?: string;
  faviconUrl?: string;
  imageUrl?: string;
  kind: PageKind;
  suggestedDestination: ClipDestination;
  suggestedTags: string[];
  wordCount: number;
  readingTimeMinutes: number;
  excerpt: string;
  contentMarkdown: string;
  selectedText?: string;
  video?: VideoMeta;
  library?: LibraryMeta;
  repo?: RepoMeta;
  highlights: PageHighlight[];
}

export interface ClipTemplate {
  id: string;
  name: string;
  destination: ClipDestination;
  builtIn?: boolean;
  body: string;
}

export interface ClipperSettings {
  defaultDestination: ClipDestination | "auto";
  autoTags: boolean;
  defaultTags: string[];
  includeTimestampByDefault: boolean;
  highlightColor: HighlightColor;
  activeTemplateByDestination: Record<ClipDestination, string>;
  customTemplates: ClipTemplate[];
}

export interface ClipDraft {
  destination: ClipDestination;
  title: string;
  url: string;
  note: string;
  tags: string[];
  includeTimestamp: boolean;
  includeFullContent: boolean;
  templateId: string;
  libraryKind: LibraryMediaKind;
  libraryMaker: string;
  libraryYear: string;
  libraryGenres: string;
  libraryRating: string;
}

export interface EpizenDeepLinkPlan {
  /** Validated epizen://capture?... URI ready to open, guaranteed within Epizen limits. */
  deepLinkUrl: string;
  /** Complete rendered Markdown document (always untruncated). */
  fullMarkdown: string;
  /** Suggested filename when downloading as .md. */
  suggestedFileName: string;
  /** True when payload exceeded epizen://capture limits or destination is Note/Library requiring clipboard/file handoff. */
  needsClipboardHandoff: boolean;
  /** Human-readable explanation when truncated/budgeted for deep link. */
  overflowReason?: string;
  /** Exact UTF-8 byte measurements matching botsiti/epiZen quick_entry.rs checks. */
  bytes: {
    urlParam: number;
    titleParam: number;
    textParam: number;
    totalDeepLink: number;
  };
}
