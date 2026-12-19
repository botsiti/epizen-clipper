import { describe, expect, it } from "vitest";
import { formatLibraryNote, suggestLibraryFolder } from "../core/libraryFormatter";

describe("libraryFormatter", () => {
  const fixedNow = new Date(2026, 11, 19, 14, 30, 0);

  it("matches Epizen's exact Book schema (including Finshed and Genre_book keys)", () => {
    const note = formatLibraryNote({
      kind: "book",
      title: "A Pattern Language",
      maker: "Christopher Alexander",
      year: "1977",
      genres: ["Architecture", "Design"],
      rating: "92",
      url: "https://www.goodreads.com/book/show/79766",
      note: "Essential reading for spatial software.",
      now: fixedNow
    });

    expect(suggestLibraryFolder("book")).toBe("Rating/books");
    expect(note).toContain("Author: Christopher Alexander\nYear: 1977\nGenre_book:\n  - Architecture\n  - Design\nRating: 92\nFinshed:\nStarted:");
    expect(note).toContain("[[00. Books]]");
    expect(note).toMatch(/addedAt: "?2026-12-19T14:30:00[+-]\d{2}:\d{2}"?/);
  });

  it("matches Epizen's Film, Album (with tracks), Podcast (sparse year), and Video schemas", () => {
    const film = formatLibraryNote({
      kind: "film",
      title: "Ikiru",
      maker: "Akira Kurosawa",
      year: "1952",
      genres: ["Drama"],
      rating: "96",
      now: fixedNow
    });
    expect(suggestLibraryFolder("film")).toBe("Rating/kino");
    expect(film).toContain("Director: Akira Kurosawa\nYear: 1952\nWatched:\nGenre:\n  - Drama\nRating: 96");
    expect(film).toContain("[[00. Kino 2026 MOC]]");

    const album = formatLibraryNote({
      kind: "album",
      title: "Antics",
      maker: "Interpol",
      year: "2004",
      genres: ["Indie Rock"],
      tracks: ["Next Exit", "Evil"],
      now: fixedNow
    });
    expect(suggestLibraryFolder("album")).toBe("Rating/music");
    expect(album).toContain("Artist: Interpol\nYear: 2004\nlistened:\ngenre:\n  - Indie Rock\nrating:\nfavorite tracks:\ntracks:\n  - Next Exit\n  - Evil");
    expect(album).toContain("[[00. Music 2026 MOC|music 2026]]");

    const podcastNoYear = formatLibraryNote({
      kind: "podcast",
      title: "On Local-First Craft",
      maker: "Tools for Thought",
      genres: ["Technology"],
      now: fixedNow
    });
    expect(suggestLibraryFolder("podcast")).toBe("Rating/podcasts");
    expect(podcastNoYear).not.toContain("Year:");
    expect(podcastNoYear).toContain("Author: Tools for Thought\nRating:\nGenre:\n  - Technology\nListened:");

    const video = formatLibraryNote({
      kind: "video",
      title: "Quiet Software",
      maker: "Studio Meridian",
      now: fixedNow
    });
    expect(suggestLibraryFolder("video")).toBe("Rating/youtube");
    expect(video).toContain("Channel: Studio Meridian\nWatched:\nrating:");
    expect(video).toContain("[[00. YouTube 2026 MOC]]");
  });
});
