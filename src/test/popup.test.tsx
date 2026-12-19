import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../popup/App";

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("Popup UI integration", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.body.className = "";
    window.history.replaceState({}, "", "/");
  });

  it("renders Today preview card with highlights, switches to Library & Settings, and toggles Markdown preview", async () => {
    window.history.replaceState({}, "", "/?fixture=article&clean=1");
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(<App />, container);
    await flush();

    // Renders brand, tabs, editable serif title, and 2 highlights
    expect(container.textContent).toContain("Epizen Clipper");
    expect(container.textContent).toContain("Highlights (2)");
    expect(container.textContent).toContain("Send to Today");

    const titleArea = container.querySelector<HTMLTextAreaElement>(".preview-title-input");
    expect(titleArea?.value).toContain("Quiet Local-First Tools");

    // Switch to Library tab
    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>("[role=\"tab\"]"));
    const libraryTab = tabs.find((t) => t.textContent?.includes("Library"))!;
    libraryTab.click();
    await flush();

    expect(container.querySelector(".library-panel")).not.toBeNull();
    expect(container.textContent).toContain("Rating/books/");
    expect(container.textContent).toContain("Copy & Open Epizen");

    // Toggle Markdown preview
    const previewBtn = container.querySelector<HTMLButtonElement>("[aria-label=\"Preview Markdown output\"]")!;
    previewBtn.click();
    await flush();
    expect(container.querySelector(".md-preview-code")?.textContent).toContain("Genre_book:");

    // Open Settings drawer
    const settingsBtn = container.querySelector<HTMLButtonElement>("[aria-label=\"Open clipper settings\"]")!;
    settingsBtn.click();
    await flush();
    expect(container.textContent).toContain("Capture defaults");
    expect(container.textContent).toContain("Templates");
  });

  it("renders YouTube fixture with timestamp toggle pill", async () => {
    window.history.replaceState({}, "", "/?fixture=youtube&clean=1");
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(<App />, container);
    await flush();

    const tsBtn = container.querySelector<HTMLButtonElement>(".timestamp-pill");
    expect(tsBtn).not.toBeNull();
    expect(tsBtn?.textContent).toContain("8:12");

    tsBtn!.click();
    await flush();
    expect(tsBtn?.getAttribute("aria-pressed")).toBe("true");
  });
});
