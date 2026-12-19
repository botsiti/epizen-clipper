import type { LibraryMeta, PageKind, RepoMeta, VideoMeta } from "./types";
import {
  extractYear,
  findSchemaNode,
  parseIsoDuration,
  readSchemaImageUrl,
  readSchemaNames,
  readSchemaString,
  type HeadMetadata
} from "./schema";
import {
  buildYouTubeTimestampUrl,
  extractDomain,
  extractYouTubeVideoId,
  formatDurationSeconds,
  parseTimeParam
} from "./url";

export interface DetectionResult {
  kind: PageKind;
  title?: string;
  author?: string;
  imageUrl?: string;
  suggestedTags: string[];
  video?: VideoMeta;
  library?: LibraryMeta;
  repo?: RepoMeta;
}

function cleanText(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed || undefined;
}

function parseClockDuration(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const parts = raw.trim().split(":").map((part) => Number(part));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return undefined;
  }
  if (parts.length === 3) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
  }
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
}

function stripSuffix(title: string | undefined, patterns: readonly RegExp[]): string | undefined {
  if (!title) return undefined;
  let result = title.trim();
  for (const pattern of patterns) {
    result = result.replace(pattern, "").trim();
  }
  return result || title.trim();
}

function uniqueStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function detectYouTubeOrVimeo(
  doc: Document,
  pageUrl: string,
  meta: HeadMetadata
): DetectionResult | undefined {
  const domain = extractDomain(pageUrl);
  const ytId = extractYouTubeVideoId(pageUrl);
  const vimeoMatch = domain === "vimeo.com" ? /^\/(\d{5,14})/.exec(new URL(pageUrl).pathname) : null;
  if (!ytId && !vimeoMatch) return undefined;

  const videoSchema = findSchemaNode(meta.schemaNodes, ["VideoObject"]);
  const videoEl = doc.querySelector("video") as HTMLVideoElement | null;

  const channel =
    readSchemaString(videoSchema?.author) ??
    cleanText(doc.querySelector("link[itemprop=\"name\"]")?.getAttribute("content")) ??
    cleanText(doc.querySelector("meta[itemprop=\"name\"]")?.getAttribute("content")) ??
    cleanText(doc.querySelector("#owner #channel-name a, ytd-channel-name a, [itemprop=\"author\"] [itemprop=\"name\"]")?.textContent) ??
    meta.author;

  const schemaDuration = parseIsoDuration(readSchemaString(videoSchema?.duration));
  const metaDuration = parseIsoDuration(
    cleanText(doc.querySelector("meta[itemprop=\"duration\"]")?.getAttribute("content"))
  );
  const domDuration =
    videoEl && Number.isFinite(videoEl.duration) && videoEl.duration > 0
      ? Math.round(videoEl.duration)
      : parseClockDuration(cleanText(doc.querySelector(".ytp-time-duration")?.textContent));

  const durationSeconds = schemaDuration ?? metaDuration ?? domDuration;
  const durationLabel = durationSeconds ? formatDurationSeconds(durationSeconds) : undefined;

  const urlTimeParam = parseTimeParam(new URL(pageUrl).searchParams.get("t"));
  const liveCurrentTime =
    videoEl && Number.isFinite(videoEl.currentTime) && videoEl.currentTime >= 1
      ? Math.floor(videoEl.currentTime)
      : urlTimeParam;

  const currentTimeSeconds = liveCurrentTime && liveCurrentTime > 0 ? liveCurrentTime : undefined;
  const currentTimeLabel = currentTimeSeconds ? formatDurationSeconds(currentTimeSeconds) : undefined;

  const thumbnailUrl = ytId
    ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
    : meta.imageUrl ?? readSchemaImageUrl(videoSchema?.thumbnailUrl, pageUrl);

  const timestampedUrl =
    ytId && currentTimeSeconds
      ? buildYouTubeTimestampUrl(ytId, currentTimeSeconds)
      : vimeoMatch && currentTimeSeconds
        ? `https://vimeo.com/${vimeoMatch[1]}#t=${currentTimeSeconds}s`
        : undefined;

  const rawTitle =
    readSchemaString(videoSchema?.name) ??
    cleanText(doc.querySelector("meta[name=\"title\"]")?.getAttribute("content")) ??
    meta.title;
  const title = stripSuffix(rawTitle, [/\s*[-–|]\s*YouTube$/i, /\s+on\s+Vimeo$/i, /^\(\d+\)\s+/]);

  const year = extractYear(meta.published ?? readSchemaString(videoSchema?.uploadDate));

  const provider = ytId ? "youtube" : "vimeo";
  return {
    kind: "video",
    title,
    author: channel,
    imageUrl: thumbnailUrl,
    suggestedTags: provider === "youtube" ? ["youtube", "video"] : ["vimeo", "video"],
    video: {
      provider,
      videoId: ytId ?? vimeoMatch?.[1],
      channel,
      durationSeconds,
      durationLabel,
      currentTimeSeconds,
      currentTimeLabel,
      timestampedUrl,
      thumbnailUrl
    },
    library: {
      kind: "video",
      maker: channel,
      year,
      genres: [],
      sourceSite: provider === "youtube" ? "YouTube" : "Vimeo"
    }
  };
}

function extractTrackList(albumSchema: Record<string, unknown> | undefined): string[] {
  if (!albumSchema) return [];
  const rawTrack = albumSchema.track;
  if (!rawTrack) return [];
  if (Array.isArray(rawTrack)) {
    return uniqueStrings(rawTrack.map((t) => readSchemaString(t) ?? "").filter(Boolean)).slice(0, 40);
  }
  if (typeof rawTrack === "object") {
    const obj = rawTrack as Record<string, unknown>;
    if (Array.isArray(obj.itemListElement)) {
      return uniqueStrings(
        obj.itemListElement
          .map((entry) => {
            if (entry && typeof entry === "object" && "item" in entry) {
              return readSchemaString((entry as Record<string, unknown>).item) ?? "";
            }
            return readSchemaString(entry) ?? "";
          })
          .filter(Boolean)
      ).slice(0, 40);
    }
  }
  return [];
}

function detectLibraryMedia(
  doc: Document,
  pageUrl: string,
  meta: HeadMetadata
): DetectionResult | undefined {
  const domain = extractDomain(pageUrl);
  const path = (() => {
    try {
      return new URL(pageUrl).pathname.toLowerCase();
    } catch {
      return "";
    }
  })();

  const bookSchema = findSchemaNode(meta.schemaNodes, ["Book"]);
  const movieSchema = findSchemaNode(meta.schemaNodes, ["Movie", "Film"]);
  const albumSchema = findSchemaNode(meta.schemaNodes, ["MusicAlbum"]);
  const podcastSchema = findSchemaNode(meta.schemaNodes, ["PodcastEpisode", "PodcastSeries"]);

  const isBookDomain =
    (domain.endsWith("goodreads.com") && path.includes("/book/")) ||
    (domain.endsWith("openlibrary.org") && (path.includes("/works/") || path.includes("/books/"))) ||
    domain.endsWith("thestorygraph.com") ||
    (domain.endsWith("bookshop.org") && path.includes("/p/books/"));

  if (bookSchema || isBookDomain) {
    const rawTitle = readSchemaString(bookSchema?.name) ?? meta.title;
    const title = stripSuffix(rawTitle, [
      /\s+by\s+.+?\s*\|\s*Goodreads$/i,
      /\s*\|\s*Goodreads$/i,
      /\s*\|\s*Open Library$/i,
      /\s*\|\s*The StoryGraph$/i,
      /\s*\|\s*Bookshop\.org$/i
    ]);
    const author =
      readSchemaNames(bookSchema?.author).join(", ") ||
      cleanText(doc.querySelector("[data-testid=\"name\"], .ContributorLink__name, [itemprop=\"author\"]")?.textContent) ||
      meta.author;
    const year = extractYear(
      readSchemaString(bookSchema?.datePublished ?? bookSchema?.copyrightYear) ?? meta.published ?? meta.description
    );
    const genres = uniqueStrings(readSchemaNames(bookSchema?.genre)).slice(0, 6);
    const imageUrl = readSchemaImageUrl(bookSchema?.image, pageUrl) ?? meta.imageUrl;

    return {
      kind: "library",
      title,
      author,
      imageUrl,
      suggestedTags: ["book", "reading"],
      library: {
        kind: "book",
        maker: author,
        year,
        genres,
        sourceSite: meta.siteName ?? domain
      }
    };
  }

  const isFilmDomain =
    (domain.endsWith("letterboxd.com") && path.startsWith("/film/")) ||
    (domain.endsWith("imdb.com") && path.startsWith("/title/")) ||
    (domain.endsWith("themoviedb.org") && path.startsWith("/movie/")) ||
    (domain.endsWith("rottentomatoes.com") && path.startsWith("/m/"));

  if (movieSchema || isFilmDomain) {
    const rawTitle = readSchemaString(movieSchema?.name) ?? meta.title;
    const titleYear = extractYear(rawTitle);
    const title = stripSuffix(rawTitle, [
      /\s*\((?:18|19|20)\d{2}\)\s*[-–•|].*$/i,
      /\s*\((?:18|19|20)\d{2}\)$/i,
      /\s*[-–|]\s*IMDb$/i,
      /\s*•\s*Letterboxd$/i,
      /\s*\|\s*Rotten Tomatoes$/i,
      /\s*—\s*The Movie Database.*$/i
    ]);
    const director =
      readSchemaNames(movieSchema?.director).join(", ") ||
      cleanText(doc.querySelector("meta[name=\"twitter:data1\"]")?.getAttribute("content")) ||
      cleanText(doc.querySelector("[data-testid=\"title-pc-principal-credit\"] a, .directorlist a")?.textContent) ||
      meta.author;
    const year =
      extractYear(readSchemaString(movieSchema?.datePublished ?? movieSchema?.dateCreated)) ??
      titleYear ??
      extractYear(meta.published);
    const genres = uniqueStrings(readSchemaNames(movieSchema?.genre)).slice(0, 6);
    const imageUrl = readSchemaImageUrl(movieSchema?.image, pageUrl) ?? meta.imageUrl;

    return {
      kind: "library",
      title,
      author: director,
      imageUrl,
      suggestedTags: ["film", "cinema"],
      library: {
        kind: "film",
        maker: director,
        year,
        genres,
        sourceSite: meta.siteName ?? domain
      }
    };
  }

  const isAlbumDomain =
    (domain === "open.spotify.com" && path.startsWith("/album/")) ||
    (domain === "music.apple.com" && path.includes("/album/")) ||
    (domain.endsWith("discogs.com") && (path.includes("/release/") || path.includes("/master/"))) ||
    (domain.endsWith("bandcamp.com") && path.startsWith("/album/")) ||
    (domain.endsWith("musicbrainz.org") && path.startsWith("/release-group/"));

  if (albumSchema || isAlbumDomain) {
    const rawTitle = readSchemaString(albumSchema?.name) ?? meta.title;
    const spotifyMatch = /^(.+?)\s*-\s*Album by\s+(.+?)(?:\s*\|\s*Spotify)?$/i.exec(rawTitle ?? "");
    const appleMatch = /^(.+?)\s+by\s+(.+?)\s+(?:on|—|-)\s+Apple Music$/i.exec(rawTitle ?? "");
    const title = spotifyMatch?.[1]?.trim() ??
      appleMatch?.[1]?.trim() ??
      stripSuffix(rawTitle, [
        /\s*\|\s*Spotify$/i,
        /\s*[-–|]\s*Apple Music$/i,
        /\s*\|\s*Discogs$/i,
        /\s*\|\s*Bandcamp$/i
      ]);
    const artist =
      readSchemaNames(albumSchema?.byArtist).join(", ") ||
      spotifyMatch?.[2]?.trim() ||
      appleMatch?.[2]?.trim() ||
      cleanText(doc.querySelector("meta[name=\"music:musician\"]")?.getAttribute("content")) ||
      meta.author;
    const year = extractYear(
      readSchemaString(albumSchema?.datePublished ?? albumSchema?.dateCreated) ??
        meta.published ??
        meta.description
    );
    const genres = uniqueStrings(readSchemaNames(albumSchema?.genre)).slice(0, 6);
    const tracks = extractTrackList(albumSchema);
    const imageUrl = readSchemaImageUrl(albumSchema?.image, pageUrl) ?? meta.imageUrl;

    return {
      kind: "library",
      title,
      author: artist,
      imageUrl,
      suggestedTags: ["music", "album"],
      library: {
        kind: "album",
        maker: artist,
        year,
        genres,
        tracks: tracks.length ? tracks : undefined,
        sourceSite: meta.siteName ?? domain
      }
    };
  }

  const isPodcastDomain =
    domain === "podcasts.apple.com" ||
    (domain === "open.spotify.com" && (path.startsWith("/episode/") || path.startsWith("/show/"))) ||
    domain.endsWith("pocketcasts.com") ||
    domain === "pca.st" ||
    domain.endsWith("overcast.fm");

  if (podcastSchema || isPodcastDomain) {
    const rawTitle = readSchemaString(podcastSchema?.name) ?? meta.title;
    const title = stripSuffix(rawTitle, [
      /\s*[-–|]\s*Apple Podcasts$/i,
      /\s*\|\s*Podcast on Spotify$/i,
      /\s*[-–|]\s*Pocket Casts$/i,
      /\s*—\s*Overcast$/i
    ]);
    const show =
      readSchemaString(podcastSchema?.partOfSeries) ??
      (readSchemaNames(podcastSchema?.author).join(", ") ||
      meta.author ||
      meta.siteName);
    const year = extractYear(readSchemaString(podcastSchema?.datePublished) ?? meta.published);
    const genres = uniqueStrings(readSchemaNames(podcastSchema?.genre)).slice(0, 5);
    const imageUrl = readSchemaImageUrl(podcastSchema?.image, pageUrl) ?? meta.imageUrl;

    return {
      kind: "library",
      title,
      author: show,
      imageUrl,
      suggestedTags: ["podcast"],
      library: {
        kind: "podcast",
        maker: show,
        year,
        genres,
        sourceSite: meta.siteName ?? domain
      }
    };
  }

  return undefined;
}

function detectGitHub(
  doc: Document,
  pageUrl: string,
  meta: HeadMetadata
): DetectionResult | undefined {
  const domain = extractDomain(pageUrl);
  if (domain !== "github.com") return undefined;

  const segments = new URL(pageUrl).pathname.split("/").filter(Boolean);
  if (segments.length < 2) return undefined;
  const owner = segments[0]!;
  const name = segments[1]!;
  if (["features", "explore", "topics", "trending", "settings", "notifications", "orgs"].includes(owner.toLowerCase())) {
    return undefined;
  }

  let kind: RepoMeta["kind"] = "repo";
  let number: string | undefined;
  if (segments[2] === "issues" && segments[3] && /^\d+$/.test(segments[3])) {
    kind = "issue";
    number = segments[3];
  } else if (segments[2] === "pull" && segments[3] && /^\d+$/.test(segments[3])) {
    kind = "pull";
    number = segments[3];
  } else if (segments[2] === "discussions" && segments[3] && /^\d+$/.test(segments[3])) {
    kind = "discussion";
    number = segments[3];
  }

  const language = cleanText(
    doc.querySelector("[itemprop=\"programmingLanguage\"], .BorderGrid-cell a[href*=\"search?l=\"] span")?.textContent
  );
  const stars = cleanText(
    doc.querySelector("#repo-stars-counter-star, a[href$=\"/stargazers\"] strong")?.textContent
  );

  const rawTitle = stripSuffix(meta.title, [/\s*·\s*GitHub$/i, /^GitHub\s*-\s*/i]);
  const title =
    kind === "repo"
      ? `${owner}/${name}`
      : rawTitle ?? `${owner}/${name}#${number ?? ""}`;

  const suggestedTags = uniqueStrings([
    "github",
    kind === "repo" ? "code" : kind,
    ...(language ? [language.toLowerCase().replace(/[^a-z0-9+#-]/g, "")] : [])
  ]).filter(Boolean);

  return {
    kind: "repo",
    title,
    author: owner,
    imageUrl: meta.imageUrl,
    suggestedTags,
    repo: {
      owner,
      name,
      kind,
      number,
      language,
      stars
    }
  };
}

export function detectPageEntity(
  doc: Document,
  pageUrl: string,
  meta: HeadMetadata
): DetectionResult | undefined {
  return (
    detectYouTubeOrVimeo(doc, pageUrl, meta) ??
    detectLibraryMedia(doc, pageUrl, meta) ??
    detectGitHub(doc, pageUrl, meta)
  );
}
