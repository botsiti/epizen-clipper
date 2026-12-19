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
  defaultNoteFolder: string;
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
  noteFolder?: string;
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

export type EpizenDeliveryRoute = "capture" | "clip" | "download-only";

export type EpizenDeliveryMode = "direct" | "inline" | "clipboard" | "download-only";

export interface EpizenDeepLinkPlan {
  /** Which Epizen desktop route handles this clip. */
  route: EpizenDeliveryRoute;
  /** Transport mode: capture direct, clip inline, clip/capture clipboard bridge, or >512 KiB download fallback. */
  deliveryMode: EpizenDeliveryMode;
  /** Validated epizen://capture?... or epizen://clip?... URI ready to open (empty when download-only). */
  deepLinkUrl: string;
  /** Complete rendered Markdown document (always untruncated). */
  fullMarkdown: string;
  /** Suggested filename when downloading as .md. */
  suggestedFileName: string;
  /** True when full Markdown must be written to clipboard prior to launching Epizen (or for >512 KiB fallback). */
  needsClipboardHandoff: boolean;
  /** Concise mode + byte label for compact UI indicators (e.g. "Inline · 4.2 KB"). */
  modeLabel: string;
  /** Optional helper or overflow note shown above the footer action bar. */
  overflowReason?: string;
  /** Exact UTF-8 byte measurements matching botsiti/epiZen Rust validators. */
  bytes: {
    urlParam: number;
    titleParam: number;
    textParam: number;
    contentBytes: number;
    totalDeepLink: number;
  };
}
