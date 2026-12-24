import JSZip from "jszip";
import type { SubmissionRecord } from "./types";
import { assignAlphabeticalRanks } from "./harness";

export interface ParsedStudentMeta {
  studentName: string;
  studentId: string;
  filenameSlug?: string | null;
  fromCanvasSlug?: boolean;
}

export function normalizeNameSlug(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-'\u2019\s,._]+/g, "");
}

function normalizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.includes(",")) {
    const [last, ...rest] = trimmed.split(",");
    const first = rest.join(",").trim();
    if (first && last.trim()) {
      return `${first} ${last.trim()}`;
    }
  }
  return trimmed;
}

function extractNameParts(displayName: string): { first: string; last: string } | null {
  const trimmed = displayName.trim();
  if (!trimmed) return null;
  if (trimmed.includes(",")) {
    const [last, ...rest] = trimmed.split(",");
    const first = rest.join(",").trim();
    if (first && last.trim()) {
      return { first, last: last.trim() };
    }
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  return { first: tokens[0], last: tokens[tokens.length - 1] };
}

/**
 * Resolves the real student name in priority order:
 * (a) a Name / Student / Author header line,
 * (b) 2 or 3 neighbouring capitalised words whose first and last words join
 *     (in either order) to match the filename slug (case/accent/hyphen/apostrophe insensitive).
 */
export function resolveStudentNameFromText(
  rawText: string,
  meta: ParsedStudentMeta
): { studentName: string; nameConfirmed: boolean } {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");

  // (a) Header line check in first 10 lines (<= 80 chars)
  const headerNameRe =
    /^\s*(?:name|student|student\s*name|author)\s*[:\-]\s*(.+)$/i;
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const trimmed = lines[i].trim();
    if (trimmed.length === 0 || trimmed.length > 80) continue;
    const m = trimmed.match(headerNameRe);
    if (m && m[1].trim().length >= 2) {
      return {
        studentName: normalizeDisplayName(m[1].trim()),
        nameConfirmed: true,
      };
    }
  }

  // (b) 2 or 3 neighbouring capitalised words matching the filename slug
  const slug = meta.filenameSlug ? normalizeNameSlug(meta.filenameSlug) : "";
  if (slug.length >= 3) {
    // Tokenize keeping word boundaries and tracking whether adjacent tokens are neighbours (spaces/punctuation within same line)
    const capWordRe = /[\p{Lu}][\p{L}'\u2019\-.]*/gu;
    for (const line of lines) {
      const matches: { word: string; start: number; end: number }[] = [];
      let m: RegExpExecArray | null;
      capWordRe.lastIndex = 0;
      while ((m = capWordRe.exec(line)) !== null) {
        const word = m[0].replace(/[.,;:!?]+$/, "");
        if (word.length > 0) {
          matches.push({ word, start: m.index, end: m.index + m[0].length });
        }
      }

      for (let i = 0; i < matches.length; i++) {
        for (const span of [2, 3]) {
          if (i + span > matches.length) continue;
          // Ensure words are neighbouring (only whitespace between them)
          let neighbouring = true;
          for (let k = i; k < i + span - 1; k++) {
            const between = line.slice(matches[k].end, matches[k + 1].start);
            if (!/^\s+$/.test(between)) {
              neighbouring = false;
              break;
            }
          }
          if (!neighbouring) continue;

          const windowWords = matches.slice(i, i + span).map((x) => x.word);
          const first = windowWords[0];
          const last = windowWords[windowWords.length - 1];
          const fl = normalizeNameSlug(first + last);
          const lf = normalizeNameSlug(last + first);
          const allFwd = normalizeNameSlug(windowWords.join(""));
          const allRev = normalizeNameSlug(
            [windowWords[windowWords.length - 1], ...windowWords.slice(0, -1)].join("")
          );
          if (fl === slug || lf === slug || allFwd === slug || allRev === slug) {
            return {
              studentName: windowWords.join(" "),
              nameConfirmed: true,
            };
          }
        }
      }
    }
  }

  // Fallback: confirmed only if filename already gave a multi-word non-generic name
  if (
    !meta.fromCanvasSlug &&
    !meta.studentName.startsWith("Student ") &&
    meta.studentName.trim().split(/\s+/).length >= 2
  ) {
    return { studentName: meta.studentName, nameConfirmed: true };
  }

  return { studentName: meta.studentName, nameConfirmed: false };
}

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Parses Canvas bulk-download filenames like:
 *   lastnamefirstname_12345_67890_Essay.pdf
 *   lastnamefirstname_LATE_12345_67890_Essay.docx
 * as well as generic filenames like:
 *   Maya_Patel_482910.txt
 */
export function parseStudentFromFilename(
  filename: string,
  fallbackIndex: number
): ParsedStudentMeta {
  const base = filename.split("/").pop() ?? filename;
  const noExt = base.replace(/\.[^.]+$/, "");

  // Canvas pattern: name_(LATE_)?studentId_submissionId_rest
  const canvasMatch = noExt.match(
    /^([a-zA-Z-]+)_(?:LATE_)?(\d{3,10})_(\d{3,12})(?:_.*)?$/
  );
  if (canvasMatch) {
    const rawName = canvasMatch[1].replace(/[-_]+/g, " ");
    const studentId = canvasMatch[2];
    return {
      studentName: titleCase(rawName),
      studentId,
      filenameSlug: canvasMatch[1],
      fromCanvasSlug: true,
    };
  }

  // Generic Name_ID pattern: Maya_Patel_482910 or Maya-Patel-S102
  const genericIdMatch = noExt.match(/^([a-zA-Z _-]+?)[_-]([A-Za-z]?\d{3,10})$/);
  if (genericIdMatch) {
    return {
      studentName: titleCase(genericIdMatch[1].replace(/[_-]+/g, " ")),
      studentId: genericIdMatch[2],
      filenameSlug: genericIdMatch[1],
      fromCanvasSlug: false,
    };
  }

  // Plain name filename
  const cleanedName = noExt
    .replace(/[_-]+/g, " ")
    .replace(/\b(essay|submission|paper|draft|final|assignment)\b/gi, "")
    .trim();

  return {
    studentName: cleanedName ? titleCase(cleanedName) : `Student ${fallbackIndex + 1}`,
    studentId: `ID-${String(1001 + fallbackIndex)}`,
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strips identifying header lines (Name:, Student:, ID:, By ..., emails)
 * and redacts any remaining occurrences of the student's name or ID in the body
 * so zero identifying information leaks into the blind grading queue.
 */
export function stripIdentifyingInfo(
  rawText: string,
  meta: ParsedStudentMeta
): { cleanedText: string; strippedHeaders: string[] } {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const lines = normalized.split("\n");
  const strippedHeaders: string[] = [];

  const headerFieldRegex =
    /^\s*(name|student|student\s*name|author|by|student\s*id|id|sis\s*id|canvas\s*id|email|netid|uin)\s*[:\-]\s*.+$/i;
  const emailRegex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const displayName = normalizeDisplayName(meta.studentName);
  const parts = extractNameParts(meta.studentName);
  const idLower = meta.studentId.trim().toLowerCase();

  // Build full-name variants ("First Last", "Last, First", "Last First")
  const fullNameVariants = new Set<string>();
  if (meta.studentName.trim().length >= 3) fullNameVariants.add(meta.studentName.trim());
  if (displayName.length >= 3) fullNameVariants.add(displayName);
  if (parts) {
    fullNameVariants.add(`${parts.first} ${parts.last}`);
    fullNameVariants.add(`${parts.last}, ${parts.first}`);
    fullNameVariants.add(`${parts.last} ${parts.first}`);
  }
  const fullVariantsLower = Array.from(fullNameVariants).map((v) => v.toLowerCase());

  // 1. Strip short (<= 80 chars) identifying header lines in first 8 lines
  const keptLines: { text: string; origIndex: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isTopRegion = i < 8;

    if (isTopRegion && trimmed.length > 0 && trimmed.length <= 80) {
      const lower = trimmed.toLowerCase();
      const matchesHeaderField = headerFieldRegex.test(trimmed);
      const matchesEmail = emailRegex.test(trimmed);
      const matchesExactName = fullVariantsLower.some(
        (v) => lower === v || lower === `by ${v}`
      );
      const matchesExactId =
        idLower.length >= 3 &&
        (lower === idLower ||
          lower.includes(`id: ${idLower}`) ||
          lower.includes(`#${idLower}`));

      if (matchesHeaderField || matchesEmail || matchesExactName || matchesExactId) {
        strippedHeaders.push(trimmed);
        continue;
      }
    }
    keptLines.push({ text: line, origIndex: i });
  }

  // 2. Redact full name variants everywhere; redact standalone first/last ONLY in first 8 and last 3 lines (whole word, matching case)
  const sortedFullVariants = Array.from(fullNameVariants).sort(
    (a, b) => b.length - a.length
  );
  const fullVariantRegexes = sortedFullVariants.map(
    (v) => new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(v)}(?![\\p{L}\\p{N}_])`, "giu")
  );
  const standalonePartRegexes: RegExp[] = [];
  if (parts) {
    for (const part of [parts.first, parts.last]) {
      if (part.length >= 2) {
        standalonePartRegexes.push(
          new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(part)}(?![\\p{L}\\p{N}_])`, "gu")
        );
      }
    }
  }
  const idRe =
    meta.studentId.trim().length >= 3 && /^\d+$/.test(meta.studentId.trim())
      ? new RegExp(`\\b${escapeRegExp(meta.studentId.trim())}\\b`, "g")
      : null;

  const redactedLines = keptLines.map(({ text, origIndex }) => {
    let out = text;
    for (const re of fullVariantRegexes) {
      out = out.replace(re, "[REDACTED NAME]");
    }
    const isEdgeLine = origIndex < 8 || origIndex >= lines.length - 3;
    if (isEdgeLine) {
      for (const re of standalonePartRegexes) {
        out = out.replace(re, "[REDACTED NAME]");
      }
    }
    if (idRe) {
      out = out.replace(idRe, "[REDACTED ID]");
    }
    out = out.replace(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      "[REDACTED EMAIL]"
    );
    return out;
  });

  const body = redactedLines.join("\n").replace(/^\n+/, "").trim();
  return { cleanedText: body, strippedHeaders };
}

export async function extractTextFromBuffer(
  filename: string,
  buffer: ArrayBuffer
): Promise<string> {
  const lower = filename.toLowerCase();

  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return new TextDecoder("utf-8").decode(buffer);
  }

  if (lower.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return result.value ?? "";
  }

  if (lower.endsWith(".pdf")) {
    const pdfjs =
      typeof window === "undefined"
        ? await import("pdfjs-dist/legacy/build/pdf.mjs")
        : await import("pdfjs-dist");
    if (typeof window !== "undefined") {
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    }
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
    });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();

      const pdfLines: { text: string; y: number | null }[] = [];
      let curText = "";
      let curY: number | null = null;
      let prevHadEOL = false;

      const flushLine = () => {
        const cleaned = curText.replace(/\s{2,}/g, " ").trim();
        if (cleaned.length > 0) {
          pdfLines.push({ text: cleaned, y: curY });
        }
        curText = "";
        curY = null;
      };

      for (const rawItem of textContent.items) {
        if (!("str" in rawItem)) continue;
        const str = rawItem.str;
        const itemY =
          Array.isArray(rawItem.transform) && rawItem.transform.length >= 6
            ? Number(rawItem.transform[5])
            : null;
        const hasEOL = "hasEOL" in rawItem && Boolean(rawItem.hasEOL);

        if (prevHadEOL) {
          flushLine();
        } else if (
          curText.length > 0 &&
          curY !== null &&
          itemY !== null &&
          Math.abs(itemY - curY) > 2
        ) {
          flushLine();
        }

        if (str.length > 0) {
          if (curY === null && itemY !== null) {
            curY = itemY;
          }
          if (curText.length === 0) {
            curText = str;
          } else if (curText.endsWith(" ") || str.startsWith(" ")) {
            curText += str;
          } else {
            curText += " " + str;
          }
        }

        prevHadEOL = hasEOL;
        if (hasEOL) {
          flushLine();
          prevHadEOL = false;
        }
      }
      flushLine();

      if (pdfLines.length === 0) continue;

      // Estimate normal line spacing from positive vertical gaps
      const gaps: number[] = [];
      for (let i = 1; i < pdfLines.length; i++) {
        const prevY = pdfLines[i - 1].y;
        const nextY = pdfLines[i].y;
        if (prevY !== null && nextY !== null) {
          const gap = Math.abs(prevY - nextY);
          if (gap > 2) gaps.push(gap);
        }
      }
      gaps.sort((a, b) => a - b);
      const normalGap =
        gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : 14;

      let pageOut = pdfLines[0].text;
      for (let i = 1; i < pdfLines.length; i++) {
        const prevY = pdfLines[i - 1].y;
        const nextY = pdfLines[i].y;
        const gap =
          prevY !== null && nextY !== null ? Math.abs(prevY - nextY) : 0;
        const isParagraphBreak = gap > normalGap * 1.45 && gap > 4;
        pageOut += (isParagraphBreak ? "\n\n" : "\n") + pdfLines[i].text;
      }
      if (pageOut.trim()) pages.push(pageOut.trim());
    }
    return pages.join("\n\n");
  }

  return "";
}

export async function ingestUploadedFiles(
  files: File[]
): Promise<{ submissions: SubmissionRecord[]; skipped: string[] }> {
  const rawItems: { filename: string; text: string }[] = [];
  const skipped: string[] = [];
  const supported = /\.(txt|md|docx|pdf)$/i;

  for (const file of files) {
    if (file.name.toLowerCase().endsWith(".zip")) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries = Object.values(zip.files);
      for (const entry of entries) {
        if (entry.dir) continue;
        const name = entry.name;
        if (name.startsWith("__MACOSX/") || name.split("/").pop()?.startsWith(".")) {
          continue;
        }
        if (!supported.test(name)) {
          skipped.push(name);
          continue;
        }
        const buf = await entry.async("arraybuffer");
        const text = await extractTextFromBuffer(name, buf);
        if (text.trim().length > 0) {
          rawItems.push({ filename: name.split("/").pop() ?? name, text });
        } else {
          skipped.push(name);
        }
      }
    } else if (supported.test(file.name)) {
      const buf = await file.arrayBuffer();
      const text = await extractTextFromBuffer(file.name, buf);
      if (text.trim().length > 0) {
        rawItems.push({ filename: file.name, text });
      } else {
        skipped.push(file.name);
      }
    } else {
      skipped.push(file.name);
    }
  }

  const built: SubmissionRecord[] = [];
  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const meta = parseStudentFromFilename(item.filename, idx);
    const { studentName, nameConfirmed } = resolveStudentNameFromText(
      item.text,
      meta
    );
    const headerIdMatch = item.text.match(
      /^\s*(?:student\s*id|id)\s*[:\-]\s*([A-Za-z0-9-]+)$/im
    );
    const resolvedMeta: ParsedStudentMeta = {
      ...meta,
      studentName,
      studentId:
        meta.studentId.startsWith("ID-") && headerIdMatch
          ? headerIdMatch[1].trim()
          : meta.studentId,
    };

    const { cleanedText, strippedHeaders } = stripIdentifyingInfo(
      item.text,
      resolvedMeta
    );
    const wordCount = cleanedText.split(/\s+/).filter(Boolean).length;
    if (wordCount === 0) {
      skipped.push(item.filename);
      continue;
    }

    built.push({
      externalKey: `sub-${String(built.length + 1).padStart(3, "0")}`,
      originalFilename: item.filename,
      studentName: resolvedMeta.studentName,
      studentId: resolvedMeta.studentId,
      alphabeticalRank: built.length + 1,
      cleanedText,
      strippedHeaders,
      wordCount,
      nameConfirmed,
      rawText: item.text,
    });
  }

  return { submissions: assignAlphabeticalRanks(built), skipped };
}
