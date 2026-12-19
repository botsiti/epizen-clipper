import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function readJson(relPath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(ROOT, relPath), "utf8")) as Record<string, unknown>;
}

describe("Cross-browser Manifest V3 configuration", () => {
  it("enforces zero always-on content scripts and minimal permissions", () => {
    const base = readJson("src/manifests/base.json");
    expect(base.manifest_version).toBe(3);
    expect(base.content_scripts).toBeUndefined();
    expect(base.host_permissions).toBeUndefined();
    expect(base.permissions).toEqual([
      "activeTab",
      "scripting",
      "storage",
      "clipboardWrite",
      "contextMenus"
    ]);
  });

  it("provides valid Chrome, Firefox (gecko), and Safari MV3 overrides", () => {
    const chrome = readJson("src/manifests/chrome.json");
    const firefox = readJson("src/manifests/firefox.json");
    const safari = readJson("src/manifests/safari.json");

    expect((chrome.background as Record<string, unknown>).service_worker).toBe("background.js");
    expect((firefox.background as Record<string, unknown>).scripts).toEqual(["background.js"]);
    expect(
      ((firefox.browser_specific_settings as Record<string, unknown>).gecko as Record<string, unknown>).id
    ).toBe("clipper@epizen.app");
    expect((safari.background as Record<string, unknown>).service_worker).toBe("background.js");
  });
});
