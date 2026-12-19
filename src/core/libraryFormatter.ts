import type { LibraryMediaKind, PageHighlight } from "./types";

export interface LibraryKindSpec {
  kind: LibraryMediaKind;
  folder: string;
  label: string;
  makerLabel: string;
  dateLabel: string;
  keys: {
    maker: string;
    year?: string;
    genre?: string;
    rating: string;
    date: string;
    started?: string;
    tracks?: string;
  };
  order: Array<keyof LibraryKindSpec["keys"]>;
  sparse?: Array<keyof LibraryKindSpec["keys"]>;
  moc: "year" | "single";
  mocName: string;
  mocAlias?: string;
  coverWidth: number;
}

/**
 * Exact mirror of botsiti/epiZen `KINDS` in src/lib/library.ts so exported Library notes
 * drop straight into `Rating/<folder>/` and are recognized natively by Epizen.
 */
export const LIBRARY_SPECS: Record<LibraryMediaKind, LibraryKindSpec> = {
  album: {
    kind: "album",
    folder: "Rating/music",
    label: "Album",
    makerLabel: "Artist",
    dateLabel: "Listened",
    keys: {
      maker: "Artist",
      year: "Year",
      date: "listened",
      genre: "genre",
      rating: "rating",
      tracks: "favorite tracks"
    },
    order: ["maker", "year", "date", "genre", "rating", "tracks"],
    moc: "year",
    mocName: "Music",
    mocAlias: "music",
    coverWidth: 240
  },
  film: {
    kind: "film",
    folder: "Rating/kino",
    label: "Film",
    makerLabel: "Director",
    dateLabel: "Watched",
    keys: {
      maker: "Director",
      year: "Year",
      date: "Watched",
      genre: "Genre",
      rating: "Rating"
    },
    order: ["maker", "year", "date", "genre", "rating"],
    moc: "year",
    mocName: "Kino",
    coverWidth: 200
  },
  book: {
    kind: "book",
    folder: "Rating/books",
    label: "Book",
    makerLabel: "Author",
    dateLabel: "Finished",
    keys: {
      maker: "Author",
      year: "Year",
      genre: "Genre_book",
      rating: "Rating",
      // Matches Epizen vault spelling (`Finshed`) in botsiti/epiZen src/lib/library.ts
      date: "Finshed",
      started: "Started"
    },
    order: ["maker", "year", "genre", "rating", "date", "started"],
    moc: "single",
    mocName: "Books",
    coverWidth: 200
  },
  podcast: {
    kind: "podcast",
    folder: "Rating/podcasts",
    label: "Podcast",
    makerLabel: "Author",
    dateLabel: "Listened",
    keys: {
      maker: "Author",
      year: "Year",
      genre: "Genre",
      rating: "Rating",
      date: "Listened"
    },
    order: ["maker", "rating", "year", "genre", "date"],
    sparse: ["year"],
    moc: "year",
    mocName: "Podcasts",
    coverWidth: 240
  },
  video: {
    kind: "video",
    folder: "Rating/youtube",
    label: "Video",
    makerLabel: "Channel",
    dateLabel: "Watched",
    keys: {
      maker: "Channel",
      date: "Watched",
      rating: "rating"
    },
    order: ["maker", "date", "rating"],
    moc: "year",
    mocName: "YouTube",
    coverWidth: 320
  }
};

export interface LibraryNoteInput {
  kind: LibraryMediaKind;
  title: string;
  maker?: string;
  year?: string;
  genres?: readonly string[];
  rating?: string;
  date?: string;
  started?: string;
  tracks?: readonly string[];
  url?: string;
  coverUrl?: string;
  note?: string;
  highlights?: readonly PageHighlight[];
  now?: Date;
}

const BARE_PATTERNS: Partial<Record<keyof LibraryKindSpec["keys"], RegExp>> = {
  year: /^\d{4}$/,
  rating: /^\d{1,3}$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  started: /^\d{4}-\d{2}-\d{2}$/
};

export function formatOffsetIsoTimestamp(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hour = pad(now.getHours());
  const minute = pad(now.getMinutes());
  const second = pad(now.getSeconds());
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offH = pad(Math.floor(absOffset / 60));
  const offM = pad(absOffset % 60);
  return `${year}-${month}-${day}T${hour}:${minute}:${second}${sign}${offH}:${offM}`;
}

export function formatLocalDate(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function yamlScalar(raw: string): string {
  const clean = raw.replace(/\r?\n/g, " ").trim();
  if (!clean) return "";
  const needsQuotes =
    /^[\s#&*!|>'"%@`[\]{},?-]/.test(clean) ||
    /[:#](?:\s|$)/.test(clean) ||
    /^(?:true|false|yes|no|null|~|-?\d+(?:\.\d+)?)$/i.test(clean) ||
    /["\\]/.test(clean);
  if (!needsQuotes) return clean;
  return `"${clean.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
}

export function formatLibraryFrontmatter(input: LibraryNoteInput): string {
  const spec = LIBRARY_SPECS[input.kind];
  const now = input.now ?? new Date();
  const values: Record<keyof LibraryKindSpec["keys"], string | string[]> = {
    maker: (input.maker ?? "").trim(),
    year: (input.year ?? "").trim(),
    genre: (input.genres ?? []).map((g) => g.trim()).filter(Boolean),
    rating: (input.rating ?? "").trim(),
    date: (input.date ?? "").trim(),
    started: (input.started ?? "").trim(),
    tracks: []
  };

  const lines: string[] = ["---"];
  for (const fieldName of spec.order) {
    const key = spec.keys[fieldName];
    if (!key) continue;
    const value = values[fieldName];
    if (Array.isArray(value)) {
      if (!value.length && spec.sparse?.includes(fieldName)) continue;
      lines.push(`${key}:`, ...value.map((item) => `  - ${yamlScalar(item)}`));
    } else {
      if (!value && spec.sparse?.includes(fieldName)) continue;
      const barePattern = BARE_PATTERNS[fieldName];
      const written = value ? (barePattern?.test(value) ? value : yamlScalar(value)) : "";
      lines.push(written ? `${key}: ${written}` : `${key}:`);
    }
  }

  if (spec.kind === "album" && input.tracks?.length) {
    lines.push("tracks:", ...input.tracks.map((track) => `  - ${yamlScalar(track)}`));
  }
  if (input.url?.trim()) {
    lines.push(`source: ${yamlScalar(input.url.trim())}`);
  }
  lines.push(`addedAt: ${yamlScalar(formatOffsetIsoTimestamp(now))}`);
  lines.push("---");
  return lines.join("\n");
}

export function formatLibraryOverviewLink(kind: LibraryMediaKind, year: number): string {
  const spec = LIBRARY_SPECS[kind];
  if (spec.moc === "single") {
    return `[[00. ${spec.mocName}]]`;
  }
  const target = `00. ${spec.mocName} ${year} MOC`;
  return spec.mocAlias ? `[[${target}|${spec.mocAlias} ${year}]]` : `[[${target}]]`;
}

export function formatLibraryNote(input: LibraryNoteInput): string {
  const now = input.now ?? new Date();
  const frontmatter = formatLibraryFrontmatter(input);
  const overview = formatLibraryOverviewLink(input.kind, now.getFullYear());
  const bodyParts: string[] = [overview];

  if (input.coverUrl?.trim()) {
    bodyParts.push(`![${input.title.replace(/[[\]]/g, "")}](${input.coverUrl.trim()})`);
  }
  if (input.url?.trim()) {
    bodyParts.push(`Source: [${input.title}](${input.url.trim()})`);
  }
  if (input.note?.trim()) {
    bodyParts.push(input.note.trim());
  }
  if (input.highlights?.length) {
    const quotes = input.highlights.map((h) => `> ${h.text.replace(/\r?\n/g, "\n> ")}`).join("\n\n");
    bodyParts.push(`### Highlights\n\n${quotes}`);
  }

  return `${frontmatter}\n\n${bodyParts.join("\n\n")}\n`;
}

export function suggestLibraryFolder(kind: LibraryMediaKind): string {
  return LIBRARY_SPECS[kind].folder;
}
