import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(__dirname, "src/popup"),
  publicDir: resolve(__dirname, "public"),
  base: "./",
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "preact"
  },
  build: {
    outDir: resolve(__dirname, "dist/.popup"),
    emptyOutDir: true,
    target: "es2022",
    cssMinify: true,
    minify: "esbuild",
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup/index.html")
      },
      output: {
        entryFileNames: "popup.js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith(".css")) return "popup.css";
          return "assets/[name][extname]";
        }
      }
    }
  }
});
