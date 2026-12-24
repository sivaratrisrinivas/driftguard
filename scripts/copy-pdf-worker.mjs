import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const src = resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs");
const pubDir = resolve("public");
const dest = resolve("public/pdf.worker.min.mjs");

if (existsSync(src)) {
  if (!existsSync(pubDir)) mkdirSync(pubDir, { recursive: true });
  copyFileSync(src, dest);
  console.log("Copied pdf.worker.min.mjs to public/");
} else {
  console.warn("pdf.worker.min.mjs not found at", src);
}
