import { describe, expect, it } from "vitest";
import { extractPageFromDocument } from "../core/extractor";
import { canonicalizeUrl, validateExternalUrl } from "../core/url";

function makeDoc(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("URL validation & canonicalization", () => {
  it("validates http(s) URLs strictly and rejects unsafe schemes or credentials", () => {
    expect(validateExternalUrl("https://example.org/maps")).toBe("https://example.org/maps");
    expect(validateExternalUrl("file:///etc/passwd")).toBeUndefined();
    expect(validateExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(validateExternalUrl("https://user:pass@example.org")).toBeUndefined();
    expect(validateExternalUrl("https://example.org/\nnewline")).toBeUndefined();
  });

  it("strips tracking query parameters and normalizes YouTube URLs", () => {
    expect(canonicalizeUrl("https://blog.example.com/post?utm_source=hn&fbclid=123&page=2")).toBe(
      "https://blog.example.com/post?page=2"
    );
    expect(canonicalizeUrl("https://youtu.be/dQw4w9WgXcQ?si=abc123&t=42")).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    );
  });
});

describe("extractPageFromDocument", () => {
  it("extracts YouTube metadata, duration, high-res thumbnail, and timestamped link", () => {
    const doc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>(2) Designing Calm Local-First Tools - YouTube</title>
          <meta property="og:title" content="Designing Calm Local-First Tools" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "VideoObject",
              "name": "Designing Calm Local-First Tools",
              "author": { "@type": "Person", "name": "Studio Meridian" },
              "duration": "PT14M22S",
              "uploadDate": "2026-09-14"
            }
          </script>
        </head>
        <body><p>A talk on calm software.</p></body>
      </html>`);

    const page = extractPageFromDocument(doc, {
      pageUrl: "https://www.youtube.com/watch?v=aBcDeF12345&t=125s&si=trackme"
    });

    expect(page.kind).toBe("video");
    expect(page.title).toBe("Designing Calm Local-First Tools");
    expect(page.canonicalUrl).toBe("https://www.youtube.com/watch?v=aBcDeF12345");
    expect(page.imageUrl).toBe("https://i.ytimg.com/vi/aBcDeF12345/hqdefault.jpg");
    expect(page.video?.channel).toBe("Studio Meridian");
    expect(page.video?.durationLabel).toBe("14:22");
    expect(page.video?.currentTimeLabel).toBe("2:05");
    expect(page.video?.timestampedUrl).toBe("https://www.youtube.com/watch?v=aBcDeF12345&t=125s");
    expect(page.library?.kind).toBe("video");
    expect(page.library?.maker).toBe("Studio Meridian");
    expect(page.suggestedTags).toContain("youtube");
  });

  it("extracts Goodreads book pages into Epizen Library book metadata", () => {
    const doc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>A Pattern Language by Christopher Alexander | Goodreads</title>
          <meta property="og:site_name" content="Goodreads" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Book",
              "name": "A Pattern Language",
              "author": [{ "@type": "Person", "name": "Christopher Alexander" }],
              "datePublished": "1977-08-25",
              "genre": ["Architecture", "Design"],
              "image": "https://images.example.com/pattern-language.jpg"
            }
          </script>
        </head>
        <body><main><p>Towns, buildings, construction.</p></main></body>
      </html>`);

    const page = extractPageFromDocument(doc, {
      pageUrl: "https://www.goodreads.com/book/show/79766.A_Pattern_Language"
    });

    expect(page.kind).toBe("library");
    expect(page.suggestedDestination).toBe("library");
    expect(page.title).toBe("A Pattern Language");
    expect(page.library).toEqual({
      kind: "book",
      maker: "Christopher Alexander",
      year: "1977",
      genres: ["Architecture", "Design"],
      sourceSite: "Goodreads"
    });
    expect(page.imageUrl).toBe("https://images.example.com/pattern-language.jpg");
  });

  it("extracts Letterboxd / IMDb film pages and Spotify album pages with tracks", () => {
    const filmDoc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>Ikiru (1952) • Letterboxd</title>
          <script type="application/ld+json">
            {
              "@type": "Movie",
              "name": "Ikiru",
              "director": { "@type": "Person", "name": "Akira Kurosawa" },
              "datePublished": "1952-10-09",
              "genre": ["Drama"]
            }
          </script>
        </head>
        <body><p>A bureaucrat searches for meaning.</p></body>
      </html>`);

    const film = extractPageFromDocument(filmDoc, {
      pageUrl: "https://letterboxd.com/film/ikiru/"
    });
    expect(film.kind).toBe("library");
    expect(film.library?.kind).toBe("film");
    expect(film.library?.maker).toBe("Akira Kurosawa");
    expect(film.library?.year).toBe("1952");
    expect(film.library?.genres).toEqual(["Drama"]);

    const albumDoc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>Antics - Album by Interpol | Spotify</title>
          <script type="application/ld+json">
            {
              "@type": "MusicAlbum",
              "name": "Antics",
              "byArtist": { "@type": "MusicGroup", "name": "Interpol" },
              "datePublished": "2004-09-27",
              "genre": ["Post-Punk Revival", "Indie Rock"],
              "track": {
                "@type": "ItemList",
                "itemListElement": [
                  { "@type": "ListItem", "item": { "name": "Next Exit" } },
                  { "@type": "ListItem", "item": { "name": "Evil" } },
                  { "@type": "ListItem", "item": { "name": "Slow Hands" } }
                ]
              }
            }
          </script>
        </head>
        <body></body>
      </html>`);

    const album = extractPageFromDocument(albumDoc, {
      pageUrl: "https://open.spotify.com/album/abc123"
    });
    expect(album.kind).toBe("library");
    expect(album.library?.kind).toBe("album");
    expect(album.library?.maker).toBe("Interpol");
    expect(album.library?.year).toBe("2004");
    expect(album.library?.tracks).toEqual(["Next Exit", "Evil", "Slow Hands"]);
  });

  it("extracts GitHub repositories and strips noise from long-form articles", () => {
    const ghDoc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>GitHub - botsiti/epiZen: Quiet local-first notes</title>
          <meta name="description" content="Quiet local-first workspace for notes and daily rhythm." />
        </head>
        <body>
          <span itemprop="programmingLanguage">TypeScript</span>
          <span id="repo-stars-counter-star">412</span>
        </body>
      </html>`);

    const repo = extractPageFromDocument(ghDoc, {
      pageUrl: "https://github.com/botsiti/epiZen"
    });
    expect(repo.kind).toBe("repo");
    expect(repo.title).toBe("botsiti/epiZen");
    expect(repo.repo?.language).toBe("TypeScript");
    expect(repo.repo?.stars).toBe("412");
    expect(repo.suggestedTags).toContain("typescript");

    const paragraphs = Array.from(
      { length: 9 },
      (_, idx) =>
        `<p>Paragraph ${idx + 1} explores how quiet software reduces cognitive load across daily writing, reading, and long-term knowledge retrieval without forcing heavy chrome or cluttered sidebars onto every screen.</p>`
    ).join("");

    const articleDoc = makeDoc(`<!doctype html>
      <html>
        <head>
          <title>Local-First Reading Systems</title>
          <meta property="og:type" content="article" />
          <meta name="author" content="Elena Vance" />
          <meta property="article:published_time" content="2026-11-02T09:00:00Z" />
        </head>
        <body>
          <nav><a href="/home">Home</a><a href="/pricing">Pricing</a></nav>
          <article>
            <h1>Local-First Reading Systems</h1>
            ${paragraphs}
          </article>
          <footer><p>Cookie preferences and legal links.</p></footer>
        </body>
      </html>`);

    const article = extractPageFromDocument(articleDoc, {
      pageUrl: "https://essays.example.com/local-first-reading"
    });
    expect(article.kind).toBe("article");
    expect(article.author).toBe("Elena Vance");
    expect(article.published).toBe("2026-11-02");
    expect(article.wordCount).toBeGreaterThan(200);
    expect(article.readingTimeMinutes).toBeGreaterThanOrEqual(1);
    expect(article.contentMarkdown).not.toContain("Cookie preferences");
    expect(article.contentMarkdown).not.toContain("# Local-First Reading Systems");

    const withSelection = extractPageFromDocument(articleDoc, {
      pageUrl: "https://essays.example.com/local-first-reading",
      selectedText: "Quiet software reduces cognitive load."
    });
    expect(withSelection.suggestedDestination).toBe("today");
    expect(withSelection.selectedText).toBe("Quiet software reduces cognitive load.");
  });
});
