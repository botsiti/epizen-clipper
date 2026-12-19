import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { build as viteBuild } from "vite";
import { build as esbuild } from "esbuild";

const ROOT = process.cwd();
const TARGET_ARG = process.argv[2] ?? "all";
const TARGETS = TARGET_ARG === "all" ? ["chrome", "firefox", "safari"] : [TARGET_ARG];

for (const t of TARGETS) {
  if (!["chrome", "firefox", "safari"].includes(t)) {
    console.error(`Unknown target "${t}". Use chrome, firefox, safari, or all.`);
    process.exit(1);
  }
}

// 1. Ensure crisp PNG icons exist
if (!existsSync(resolve(ROOT, "public/icons/icon-128.png"))) {
  execFileSync(process.execPath, [resolve(ROOT, "scripts/generate-icons.mjs")], { stdio: "inherit" });
}

// 2. Build popup bundle with Vite
await viteBuild({ configFile: resolve(ROOT, "vite.config.ts"), logLevel: "warn" });

// 3. Build self-contained MV3 background & on-demand content scripts with esbuild
const scriptsOut = resolve(ROOT, "dist/.scripts");
rmSync(scriptsOut, { recursive: true, force: true });
mkdirSync(resolve(scriptsOut, "content"), { recursive: true });

await esbuild({
  entryPoints: [resolve(ROOT, "src/background/serviceWorker.ts")],
  outfile: resolve(scriptsOut, "background.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022"
});

for (const name of ["extractPage", "highlighter"]) {
  await esbuild({
    entryPoints: [resolve(ROOT, `src/content/${name}.ts`)],
    outfile: resolve(scriptsOut, `content/${name}.js`),
    bundle: true,
    minify: true,
    format: "iife",
    globalName: "__epizenScriptEntry",
    footer: { js: "__epizenScriptEntry.run();" },
    target: "es2022"
  });
}

// 4. Assemble per-browser MV3 dist folders
const baseManifest = JSON.parse(readFileSync(resolve(ROOT, "src/manifests/base.json"), "utf8"));

function listFilesRecursive(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else {
      out.push(full);
    }
  }
  return out.sort();
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

for (const target of TARGETS) {
  const outDir = resolve(ROOT, "dist", target);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  cpSync(resolve(ROOT, "dist/.popup"), outDir, { recursive: true });
  cpSync(scriptsOut, outDir, { recursive: true });

  const override = JSON.parse(readFileSync(resolve(ROOT, `src/manifests/${target}.json`), "utf8"));
  const merged = { ...baseManifest, ...override };
  writeFileSync(resolve(outDir, "manifest.json"), `${JSON.stringify(merged, null, 2)}\n`);

  const files = listFilesRecursive(outDir);
  let totalRaw = 0;
  let totalGzip = 0;
  console.log(`\n=== dist/${target} ===`);
  for (const file of files) {
    const buf = readFileSync(file);
    const gz = gzipSync(buf);
    totalRaw += buf.length;
    totalGzip += gz.length;
    console.log(`  ${relative(outDir, file).padEnd(28)} ${formatKb(buf.length).padStart(10)}  (gzip ${formatKb(gz.length)})`);
  }
  console.log(`  ${"TOTAL".padEnd(28)} ${formatKb(totalRaw).padStart(10)}  (gzip ${formatKb(totalGzip)})`);
}

// Clean staging dirs
rmSync(resolve(ROOT, "dist/.popup"), { recursive: true, force: true });
rmSync(scriptsOut, { recursive: true, force: true });
