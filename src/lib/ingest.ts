import JSZip from "jszip";
import type { SubmissionRecord } from "./types";
import { assignAlphabeticalRanks } from "./harness";

export interface ParsedStudentMeta {
  studentName: string;
  studentId: string;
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
    };
  }

  // Generic Name_ID pattern: Maya_Patel_482910 or Maya-Patel-S102
  const genericIdMatch = noExt.match(/^([a-zA-Z _-]+?)[_-]([A-Za-z]?\d{3,10})$/);
  if (genericIdMatch) {
    return {
      studentName: titleCase(genericIdMatch[1].replace(/[_-]+/g, " ")),
      studentId: genericIdMatch[2],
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
  const nameLower = meta.studentName.trim().toLowerCase();
  const idLower = meta.studentId.trim().toLowerCase();

  const keptLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isTopRegion = i < 8;

    if (isTopRegion && trimmed.length > 0 && trimmed.length <= 80) {
      const lower = trimmed.toLowerCase();
      const matchesHeaderField = headerFieldRegex.test(trimmed);
      const matchesEmail = emailRegex.test(trimmed);
      const matchesExactName =
        nameLower.length >= 3 &&
        (lower === nameLower || lower === `by ${nameLower}`);
      const matchesExactId =
        idLower.length >= 3 &&
        (lower === idLower || lower.includes(`id: ${idLower}`) || lower.includes(`#${idLower}`));

      if (matchesHeaderField || matchesEmail || matchesExactName || matchesExactId) {
        strippedHeaders.push(trimmed);
        continue;
      }
    }
    keptLines.push(line);
  }

  let body = keptLines.join("\n").replace(/^\n+/, "").trim();

  // Redact any residual occurrence of the full student name or student ID in body text
  if (meta.studentName.trim().length >= 3) {
    const nameRe = new RegExp(escapeRegExp(meta.studentName.trim()), "gi");
    body = body.replace(nameRe, "[REDACTED NAME]");
  }
  if (meta.studentId.trim().length >= 3 && /^\d+$/.test(meta.studentId.trim())) {
    const idRe = new RegExp(`\\b${escapeRegExp(meta.studentId.trim())}\\b`, "g");
    body = body.replace(idRe, "[REDACTED ID]");
  }
  // Redact any email addresses in body
  body = body.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED EMAIL]");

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
    // Also detect "Name: ..." header if filename was generic
    const headerNameMatch = item.text.match(/^\s*(?:name|student|author)\s*:\s*(.+)$/im);
    const headerIdMatch = item.text.match(/^\s*(?:student\s*id|id)\s*:\s*([A-Za-z0-9-]+)$/im);
    const resolvedMeta: ParsedStudentMeta = {
      studentName:
        meta.studentName.startsWith("Student ") && headerNameMatch
          ? headerNameMatch[1].trim()
          : meta.studentName,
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
    });
  }

  return { submissions: assignAlphabeticalRanks(built), skipped };
}
