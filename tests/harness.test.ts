import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import {
  buildQueue,
  computeSessionReport,
  evaluateDrift,
  exportCanvasCsv,
  mulberry32,
  resolveBackpressureGate,
  rubricMaxPoints,
  scoreToLetterGrade,
  submitGradeToSession,
} from "@/lib/harness";
import {
  parseStudentFromFilename,
  stripIdentifyingInfo,
  ingestUploadedFiles,
} from "@/lib/ingest";
import { DEFAULT_RUBRIC, getDemoSubmissions } from "@/data/demoStack";
import type { DriftGuardSession, RubricCriterion } from "@/lib/types";

function makeSession(
  mode: "fast_track" | "full_stack",
  seed: number
): DriftGuardSession {
  const subs = getDemoSubmissions();
  const { submissions, queueOrder } = buildQueue(subs, mode, seed);
  const now = new Date().toISOString();
  return {
    sessionToken: `dg_test_seed_${seed}`,
    ownerToken: "ow_test_owner_token_123456",
    title: `Sim Session ${seed}`,
    mode,
    rubric: DEFAULT_RUBRIC,
    submissions,
    queueOrder,
    grades: [],
    driftEvents: [],
    currentIndex: 0,
    isLocked: false,
    pendingDriftEventId: null,
    flaggedSlotIndices: [],
    elapsedSeconds: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function scoresForTarget(
  rubric: RubricCriterion[],
  targetTotal: number
): Record<string, number> {
  const maxPts = rubricMaxPoints(rubric);
  const ratio = Math.max(0, Math.min(1, targetTotal / maxPts));
  const out: Record<string, number> = {};
  let running = 0;
  rubric.forEach((c, idx) => {
    if (idx === rubric.length - 1) {
      out[c.id] = Math.max(0, Math.min(c.maxPoints, Math.round(targetTotal - running)));
    } else {
      const val = Math.round(c.maxPoints * ratio);
      out[c.id] = val;
      running += val;
    }
  });
  return out;
}

describe("DriftGuard Ingest & Blind Anonymization", () => {
  it("parses Canvas bulk-download filenames including LATE submissions", () => {
    const a = parseStudentFromFilename("alvarezsofia_482910_991201_essay.pdf", 0);
    expect(a.studentId).toBe("482910");
    expect(a.studentName.toLowerCase()).toContain("alvarez");

    const b = parseStudentFromFilename("patelananya_LATE_482927_991218_final.docx", 1);
    expect(b.studentId).toBe("482927");
    expect(b.studentName.toLowerCase()).toContain("patel");
  });

  it("strips identifying headers and redacts residual names/IDs across all 25 demo essays", () => {
    const subs = getDemoSubmissions();
    expect(subs).toHaveLength(25);
    for (const sub of subs) {
      expect(sub.strippedHeaders.length).toBeGreaterThanOrEqual(1);
      expect(sub.cleanedText).not.toContain(sub.studentId);
      const [last, first] = sub.studentName.split(",").map((s) => s.trim());
      if (first && last) {
        expect(sub.cleanedText.toLowerCase()).not.toContain(
          `${first} ${last}`.toLowerCase()
        );
      }
      expect(sub.cleanedText).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
    }
  });

  it("ingests a real Canvas-style ZIP archive with TXT files and ignores __MACOSX", async () => {
    const zip = new JSZip();
    zip.file(
      "smithjohn_90011_55110_essay.txt",
      "Name: John Smith\nStudent ID: 90011\n\nThis essay argues for pedestrian plazas."
    );
    zip.file(
      "doejane_90012_55111_essay.txt",
      "Student: Jane Doe\nID: 90012\n\nTransit readiness must precede car bans."
    );
    zip.file("__MACOSX/._smithjohn_90011_55110_essay.txt", "garbage");
    const bytes = await zip.generateAsync({ type: "arraybuffer" });
    const file = new File([bytes], "submissions.zip", { type: "application/zip" });

    const { submissions } = await ingestUploadedFiles([file]);
    expect(submissions).toHaveLength(2);
    for (const s of submissions) {
      expect(s.cleanedText).not.toContain(s.studentId);
      expect(s.cleanedText).not.toContain("Name:");
      expect(s.cleanedText).not.toContain("Student:");
    }
  });
});

describe("DriftGuard 150-Run Seeded Grading-Session Simulations", () => {
  it("runs 150 seeded sessions verifying randomization, anchor placement, layout mutation, drift gating, and Canvas CSV integrity", () => {
    const TOTAL_SIMS = 150;
    let fastTrackCount = 0;
    let fullStackCount = 0;
    let totalGatesFired = 0;
    let totalAnchorsChecked = 0;
    let rhoSum = 0;

    for (let sim = 1; sim <= TOTAL_SIMS; sim++) {
      const mode = sim % 2 === 0 ? "fast_track" : "full_stack";
      if (mode === "fast_track") fastTrackCount++;
      else fullStackCount++;

      let session = makeSession(mode, sim * 7919);
      const rng = mulberry32(sim * 104729);

      // 1. Alphabetical bias removal check: never identical to alphabetical order
      const canonicalSlots = session.queueOrder.filter((s) => !s.isSilentAnchor);
      expect(canonicalSlots).toHaveLength(25);
      const subMap = new Map(session.submissions.map((s) => [s.externalKey, s]));
      const alphaRanks = canonicalSlots.map(
        (s) => subMap.get(s.submissionKey)!.alphabeticalRank
      );
      const isIdentity = alphaRanks.every((r, idx) => r === idx + 1);
      expect(isIdentity).toBe(false);

      // 2. Blind labels never reveal student names, IDs, or "anchor"
      for (const slot of session.queueOrder) {
        const sub = subMap.get(slot.submissionKey)!;
        expect(slot.blindLabel.toLowerCase()).not.toContain("anchor");
        expect(slot.blindLabel).not.toContain(sub.studentName);
        expect(slot.blindLabel).not.toContain(sub.studentId);
      }

      // 3. Silent anchor placement & non-semantic layout mutation invariants
      const anchorSlots = session.queueOrder.filter((s) => s.isSilentAnchor);
      if (mode === "fast_track") {
        expect(anchorSlots).toHaveLength(1);
        expect(anchorSlots[0].slotIndex).toBe(4); // 1-based #5
        expect(anchorSlots[0].anchorOfSlotIndex).toBeLessThan(3);
      } else {
        expect(anchorSlots).toHaveLength(2);
        expect(anchorSlots[0].slotIndex).toBe(14); // 1-based #15
        expect(anchorSlots[1].slotIndex).toBe(26); // 1-based #27 (25 essays + 2 anchors)
        expect(anchorSlots[0].anchorOfSlotIndex).toBeLessThan(5);
      }

      // Verify layout mutation: anchor MUST have strictly different layoutVariant from original
      const seenVariantsByAnchorSub = new Set<string>();
      const origSlot = session.queueOrder[anchorSlots[0].anchorOfSlotIndex!];
      seenVariantsByAnchorSub.add(origSlot.layoutVariant);
      for (const aSlot of anchorSlots) {
        expect(seenVariantsByAnchorSub.has(aSlot.layoutVariant)).toBe(false);
        seenVariantsByAnchorSub.add(aSlot.layoutVariant);
      }

      // 4. Simulate human grading with realistic fatigue drift on half the runs
      const injectFatigueDrift = sim % 3 !== 0; // 100 drifting runs, 50 steady runs
      const anchorOriginalScores = new Map<string, number>();

      while (session.currentIndex < session.queueOrder.length) {
        const slot = session.queueOrder[session.currentIndex];
        let targetScore: number;

        if (!slot.isSilentAnchor) {
          // Base quality score 65..95
          targetScore = Math.round(65 + rng() * 30);
          if (anchorSlots.some((a) => a.submissionKey === slot.submissionKey)) {
            anchorOriginalScores.set(slot.submissionKey, targetScore);
          }
        } else {
          totalAnchorsChecked++;
          const orig = anchorOriginalScores.get(slot.submissionKey) ?? 80;
          if (injectFatigueDrift) {
            // Force >= 12pt fatigue drop (guaranteed >= 10% and >= 1 letter grade)
            targetScore = Math.max(40, orig - 12);
          } else {
            // Stay within +-2pts and same major letter band
            const bandFloor = Math.floor(orig / 10) * 10;
            const bandCeil = Math.min(99, bandFloor + 9);
            targetScore = Math.min(bandCeil, Math.max(bandFloor, orig - 1));
          }
        }

        const res = submitGradeToSession(session, {
          criterionScores: scoresForTarget(session.rubric, targetScore),
          comment: `Graded slot ${slot.slotIndex + 1}`,
        });
        session = res.nextSession;

        if (slot.isSilentAnchor && injectFatigueDrift) {
          // Gate MUST fire and lock the queue
          expect(res.driftEvent).not.toBeNull();
          expect(session.isLocked).toBe(true);
          expect(session.pendingDriftEventId).toBe(res.driftEvent!.id);
          totalGatesFired++;

          // Attempting to submit next grade while locked MUST throw
          expect(() =>
            submitGradeToSession(session, {
              criterionScores: scoresForTarget(session.rubric, 80),
              comment: "Should fail while locked",
            })
          ).toThrow(/locked/i);

          // Resolve Backpressure Gate
          const resolution =
            sim % 3 === 1
              ? "keep_earlier"
              : sim % 3 === 2
              ? "reconciled"
              : "keep_newer";
          const reconciledTarget =
            resolution === "reconciled"
              ? Math.round((res.driftEvent!.earlierScore + res.driftEvent!.anchorScore) / 2)
              : undefined;
          session = resolveBackpressureGate(session, {
            eventId: res.driftEvent!.id,
            resolution,
            customReconciledScore: reconciledTarget,
            flagDriftWindow: true,
          });
          // Track updated agreed score so any subsequent anchor repeat drops >= 12 pts from the agreed score
          const newAgreed =
            resolution === "keep_earlier"
              ? res.driftEvent!.earlierScore
              : resolution === "keep_newer"
              ? res.driftEvent!.anchorScore
              : reconciledTarget!;
          anchorOriginalScores.set(slot.submissionKey, newAgreed);
          expect(session.isLocked).toBe(false);
          expect(session.pendingDriftEventId).toBeNull();
        } else if (slot.isSilentAnchor && !injectFatigueDrift) {
          expect(res.driftEvent).toBeNull();
          expect(session.isLocked).toBe(false);
        }
      }

      // 5. Verify Canvas CSV export integrity
      const csv = exportCanvasCsv(session.submissions, session.grades, session.rubric);
      const lines = csv.trim().split("\n");
      // 1 header + 25 unique students (ZERO duplicate silent anchor rows!)
      expect(lines).toHaveLength(26);

      // Every real student ID appears exactly once
      for (const sub of session.submissions) {
        const matches = lines.filter((l) => l.includes(sub.studentId));
        expect(matches).toHaveLength(1);
      }

      // 6. Verify Session Drift Report stats
      const report = computeSessionReport(session);
      expect(report.totalUniquePapers).toBe(25);
      expect(report.gradedUniquePapers).toBe(25);
      rhoSum += report.alphabeticalSpearmanRho;
    }

    expect(fastTrackCount).toBe(75);
    expect(fullStackCount).toBe(75);
    expect(totalGatesFired).toBeGreaterThanOrEqual(100);
    expect(totalAnchorsChecked).toBe(75 * 1 + 75 * 2);
    // Average Spearman rho across 150 randomizations should be close to 0 (proving no alphabetical bias)
    const meanRho = rhoSum / TOTAL_SIMS;
    expect(Math.abs(meanRho)).toBeLessThan(0.15);
  });

  it("Bug 3: fires only when difference is >= 10 percentage points (80->79 and 89->80 do not fire; 88->78 fires)", () => {
    const makeGrade = (slotIndex: number, total: number, isSilentAnchor: boolean) => ({
      slotIndex,
      submissionKey: "demo-01",
      isSilentAnchor,
      criterionScores: scoresForTarget(DEFAULT_RUBRIC, total),
      totalScore: total,
      letterGrade: scoreToLetterGrade(total),
      comment: "",
      reconciledScore: null,
      recheckCompleted: false,
      gradedAt: "2026-12-24T00:00:00.000Z",
    });

    const g80 = makeGrade(1, 80, false);
    const g79 = makeGrade(4, 79, true);
    expect(
      evaluateDrift({ earlierGrade: g80, anchorGrade: g79, rubric: DEFAULT_RUBRIC, allGrades: [g80, g79] })
    ).toBeNull();

    const g89 = makeGrade(1, 89, false);
    const g80r = makeGrade(4, 80, true);
    expect(
      evaluateDrift({ earlierGrade: g89, anchorGrade: g80r, rubric: DEFAULT_RUBRIC, allGrades: [g89, g80r] })
    ).toBeNull();

    const g88 = makeGrade(1, 88, false);
    const g78 = makeGrade(4, 78, true);
    const fired = evaluateDrift({
      earlierGrade: g88,
      anchorGrade: g78,
      rubric: DEFAULT_RUBRIC,
      allGrades: [g88, g78],
    });
    expect(fired).not.toBeNull();
    expect(fired!.scoreDelta).toBe(-10);
    expect(fired!.letterGradeSteps).toBe(1);
  });

  it("Bug 3: 20,000-session seeded simulation keeps false alarms < 7% and measures detection for 5, 8, and 12 pt drift by #15", () => {
    const SESSIONS = 20000;
    const rng = mulberry32(20261224);
    const randNormal = () => {
      let u1 = rng();
      if (u1 < 1e-12) u1 = 1e-12;
      const u2 = rng();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };

    const runScenario = (driftAt15: number) => {
      let caughtFirst = 0;
      let caughtSession = 0;
      const emptyCrit = { thesis: 0, evidence: 0, counterargument: 0, clarity: 0 };

      for (let i = 0; i < SESSIONS; i++) {
        const trueQuality = 65 + rng() * 30; // Uniform(65, 95)
        const origPos = 1 + Math.floor(rng() * 5); // 1..5
        const driftAt = (pos: number) => driftAt15 * ((pos - 1) / 14);

        const sOrig = Math.max(0, Math.min(100, Math.round(trueQuality - driftAt(origPos) + randNormal() * 3)));
        const s15 = Math.max(0, Math.min(100, Math.round(trueQuality - driftAt(15) + randNormal() * 3)));
        const s27 = Math.max(0, Math.min(100, Math.round(trueQuality - driftAt(27) + randNormal() * 3)));

        const gOrig = {
          slotIndex: origPos - 1,
          submissionKey: "sim",
          isSilentAnchor: false,
          criterionScores: emptyCrit,
          totalScore: sOrig,
          letterGrade: scoreToLetterGrade(sOrig),
          comment: "",
          reconciledScore: null,
          recheckCompleted: false,
          gradedAt: "2026-12-24T00:00:00.000Z",
        };
        const g15 = {
          ...gOrig,
          slotIndex: 14,
          isSilentAnchor: true,
          totalScore: s15,
          letterGrade: scoreToLetterGrade(s15),
        };
        const g27 = {
          ...gOrig,
          slotIndex: 26,
          isSilentAnchor: true,
          totalScore: s27,
          letterGrade: scoreToLetterGrade(s27),
        };

        const e1 = evaluateDrift({
          earlierGrade: gOrig,
          anchorGrade: g15,
          rubric: DEFAULT_RUBRIC,
          allGrades: [gOrig, g15],
          eventId: "e1",
        });
        const e2 = evaluateDrift({
          earlierGrade: gOrig,
          anchorGrade: g27,
          rubric: DEFAULT_RUBRIC,
          allGrades: [gOrig, g15, g27],
          eventId: "e2",
        });

        if (e1 !== null) caughtFirst++;
        if (e1 !== null || e2 !== null) caughtSession++;
      }

      return {
        firstPct: Math.round((caughtFirst / SESSIONS) * 10000) / 100,
        sessionPct: Math.round((caughtSession / SESSIONS) * 10000) / 100,
      };
    };

    const noDrift = runScenario(0);
    const d5 = runScenario(5);
    const d8 = runScenario(8);
    const d12 = runScenario(12);

    console.log(
      `[20k-sim] no-drift false alarm: first=${noDrift.firstPct}% session=${noDrift.sessionPct}% | ` +
        `drift=5pt: first=${d5.firstPct}% session=${d5.sessionPct}% | ` +
        `drift=8pt: first=${d8.firstPct}% session=${d8.sessionPct}% | ` +
        `drift=12pt: first=${d12.firstPct}% session=${d12.sessionPct}%`
    );

    expect(noDrift.sessionPct).toBeLessThan(7);
  });
});

function buildOnePagePdf(lines: { text: string; y: number }[]): ArrayBuffer {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const ops = lines
    .map((l) => `BT /F1 12 Tf 1 0 0 1 72 ${l.y} Tm (${esc(l.text)}) Tj ET`)
    .join("\n");
  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${ops.length} >>\nstream\n${ops}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new TextEncoder().encode(pdf);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("Bug 1: PDF line preservation and long header lines", () => {
  it("keeps all essay text and strips Name and Student ID from a real one-page PDF", async () => {
    const pdfBuf = buildOnePagePdf([
      { text: "Name: John Smith", y: 720 },
      { text: "Student ID: 90011", y: 704 },
      { text: "Historic downtown streets work best when people come before through-traffic.", y: 672 },
      { text: "Narrow lanes were never meant to hold two-ton private vehicles all day.", y: 656 },
      { text: "Timed delivery windows and frequent shuttles keep shops and clinics open.", y: 624 },
    ]);
    const file = new File([pdfBuf], "smithjohn_90011_55110_essay.pdf", {
      type: "application/pdf",
    });

    const { submissions, skipped } = await ingestUploadedFiles([file]);
    expect(skipped).toHaveLength(0);
    expect(submissions).toHaveLength(1);
    const cleaned = submissions[0].cleanedText;
    expect(cleaned).toContain("Historic downtown streets work best");
    expect(cleaned).toContain("Timed delivery windows and frequent shuttles");
    expect(cleaned).not.toContain("John Smith");
    expect(cleaned).not.toContain("90011");
  });

  it("keeps essay text when a single long line starts with Name and Student ID", () => {
    const longLine =
      "Name: John Smith Student ID: 90011 This essay argues that historic downtown cores should prioritize pedestrians, frequent buses, and timed freight access.";
    const { cleanedText } = stripIdentifyingInfo(longLine, {
      studentName: "John Smith",
      studentId: "90011",
    });
    expect(cleanedText).toContain("This essay argues that historic downtown cores");
    expect(cleanedText).not.toContain("John Smith");
    expect(cleanedText).not.toContain("90011");
  });
});

describe("Bug 2: Real student name resolution and body-safe redaction", () => {
  it("redacts top line, mid-sentence, and self-introduction for Canvas slug smithjohn_90011_55110_essay.txt and exports real name", async () => {
    const text = [
      "John Smith",
      "Urban Policy 210",
      "",
      "I, John Smith, argue that historic cores should prioritize pedestrians.",
      "My name is John Smith and I have lived near a downtown transit hub for years.",
    ].join("\n");
    const file = new File([text], "smithjohn_90011_55110_essay.txt", {
      type: "text/plain",
    });

    const { submissions } = await ingestUploadedFiles([file]);
    expect(submissions).toHaveLength(1);
    const sub = submissions[0];
    expect(sub.studentName).toBe("John Smith");
    expect(sub.cleanedText).not.toContain("John Smith");
    expect(sub.cleanedText).not.toMatch(/\bJohn\b/);
    expect(sub.cleanedText).not.toMatch(/\bSmith\b/);

    const csv = exportCanvasCsv(submissions, [], DEFAULT_RUBRIC);
    expect(csv).toContain("John Smith");
    expect(csv).not.toContain("Smithjohn");
  });

  it("handles hyphenated names, accented names, and Last, First headers", async () => {
    const hyphenFile = new File(
      [[
        "By Mary-Jane Parker",
        "",
        "As Mary-Jane Parker notes, timed freight windows reduce congestion.",
      ].join("\n")],
      "parkermaryjane_90021_55120_essay.txt",
      { type: "text/plain" }
    );

    const accentFile = new File(
      [[
        "José García",
        "",
        "In this paper, José García evaluates Stockholm's cordon toll.",
      ].join("\n")],
      "garciajose_90022_55121_essay.txt",
      { type: "text/plain" }
    );

    const lastFirstFile = new File(
      [[
        "Name: Chen, Mei-Ling",
        "Student ID: 90023",
        "",
        "Mei-Ling Chen argues that pricing outperforms blanket bans.",
        "Signed: Chen, Mei-Ling",
      ].join("\n")],
      "chenmeiling_90023_55122_essay.txt",
      { type: "text/plain" }
    );

    const { submissions } = await ingestUploadedFiles([
      hyphenFile,
      accentFile,
      lastFirstFile,
    ]);
    expect(submissions).toHaveLength(3);

    const byId = new Map(submissions.map((s) => [s.studentId, s]));
    expect(byId.get("90021")!.studentName).toBe("Mary-Jane Parker");
    expect(byId.get("90021")!.cleanedText).not.toContain("Mary-Jane Parker");

    expect(byId.get("90022")!.studentName).toBe("José García");
    expect(byId.get("90022")!.cleanedText).not.toContain("José García");

    expect(byId.get("90023")!.studentName).toBe("Mei-Ling Chen");
    expect(byId.get("90023")!.cleanedText).not.toContain("Mei-Ling Chen");
    expect(byId.get("90023")!.cleanedText).not.toContain("Chen, Mei-Ling");
  });

  it("keeps the word London in the main body of an essay by a student surnamed London", async () => {
    const lines = [
      "Name: Claire London",
      "Student ID: 90030",
      "Course: Urban Policy 210",
      "Date: Oct 14",
      "Section 2",
      "Assignment 1",
      "Draft Final",
      "---",
      "Line 9 filler paragraph introducing historic downtown street grids.",
      "Line 10 filler discussing narrow pre-war pedestrian alleys and commerce.",
      "In London, congestion pricing reduced inner-city traffic without hurting shops.",
      "Line 12 filler on timed freight windows and paratransit access.",
      "Line 13 filler on perimeter garages and bus rapid transit headways.",
      "Line 14 filler concluding that pricing outperforms outright prohibition.",
      "Line 15 closing sentence.",
    ];
    const file = new File([lines.join("\n")], "londonclaire_90030_55130_essay.txt", {
      type: "text/plain",
    });

    const { submissions } = await ingestUploadedFiles([file]);
    expect(submissions).toHaveLength(1);
    expect(submissions[0].studentName).toBe("Claire London");
    expect(submissions[0].cleanedText).not.toContain("Claire London");
    expect(submissions[0].cleanedText).toContain("In London, congestion pricing");
  });
});

describe("Bug 4: Drift alarm compares against the teacher's agreed score", () => {
  function runFullStackWithAnchorScores(
    firstAnchorResolution: {
      resolution: "keep_earlier" | "keep_newer" | "reconciled";
      customReconciledScore?: number;
    },
    origScore: number,
    repeat1Score: number,
    repeat2Score: number
  ) {
    let session = makeSession("full_stack", 4242);
    const anchorSlots = session.queueOrder.filter((s) => s.isSilentAnchor);
    expect(anchorSlots).toHaveLength(2);
    const anchorSubKey = anchorSlots[0].submissionKey;
    const repeat1SlotIdx = anchorSlots[0].slotIndex;
    const repeat2SlotIdx = anchorSlots[1].slotIndex;

    let secondAlarmFired = false;

    while (session.currentIndex < session.queueOrder.length) {
      const slot = session.queueOrder[session.currentIndex];
      let target = 80;
      if (slot.submissionKey === anchorSubKey) {
        if (!slot.isSilentAnchor) target = origScore;
        else if (slot.slotIndex === repeat1SlotIdx) target = repeat1Score;
        else if (slot.slotIndex === repeat2SlotIdx) target = repeat2Score;
      }

      const res = submitGradeToSession(session, {
        criterionScores: scoresForTarget(session.rubric, target),
        comment: "",
      });
      session = res.nextSession;

      if (slot.slotIndex === repeat1SlotIdx) {
        expect(res.driftEvent).not.toBeNull();
        session = resolveBackpressureGate(session, {
          eventId: res.driftEvent!.id,
          resolution: firstAnchorResolution.resolution,
          customReconciledScore: firstAnchorResolution.customReconciledScore,
          flagDriftWindow: false,
        });
      } else if (slot.slotIndex === repeat2SlotIdx && res.driftEvent) {
        secondAlarmFired = true;
        session = resolveBackpressureGate(session, {
          eventId: res.driftEvent.id,
          resolution: "keep_earlier",
          flagDriftWindow: false,
        });
      }
    }

    return { session, secondAlarmFired };
  }

  it("88, then 72 with Keep Newer, then 72 again: no second alarm", () => {
    const { secondAlarmFired } = runFullStackWithAnchorScores(
      { resolution: "keep_newer" },
      88,
      72,
      72
    );
    expect(secondAlarmFired).toBe(false);
  });

  it("88, then 72 with Keep Earlier, then 72 again: alarm fires", () => {
    const { secondAlarmFired } = runFullStackWithAnchorScores(
      { resolution: "keep_earlier" },
      88,
      72,
      72
    );
    expect(secondAlarmFired).toBe(true);
  });

  it("88, then 72 reconciled to 80, then 79: no alarm", () => {
    const { secondAlarmFired } = runFullStackWithAnchorScores(
      { resolution: "reconciled", customReconciledScore: 80 },
      88,
      72,
      79
    );
    expect(secondAlarmFired).toBe(false);
  });
});

describe("Bug 5: Canvas CSV criterion scores match the agreed final score", () => {
  it("44+44, then 35+35 with Keep Newer exports 70, 35, 35; custom reconciled score leaves criterion cells blank; every row with criteria sums to final score", () => {
    const twoCritRubric: RubricCriterion[] = [
      {
        id: "c1",
        name: "Argument",
        maxPoints: 50,
        anchors: { high: "H", mid: "M", low: "L" },
      },
      {
        id: "c2",
        name: "Evidence",
        maxPoints: 50,
        anchors: { high: "H", mid: "M", low: "L" },
      },
    ];

    const subs = getDemoSubmissions().slice(0, 3);
    const grades = [
      // Student 0: 44+44=88, repeat 35+35=70, Keep Newer -> reconciledScore=70
      {
        slotIndex: 0,
        submissionKey: subs[0].externalKey,
        isSilentAnchor: false,
        criterionScores: { c1: 44, c2: 44 },
        totalScore: 88,
        letterGrade: "B+",
        comment: "Original",
        reconciledScore: 70,
        recheckCompleted: false,
        gradedAt: "2026-12-24T00:00:00.000Z",
      },
      {
        slotIndex: 3,
        submissionKey: subs[0].externalKey,
        isSilentAnchor: true,
        criterionScores: { c1: 35, c2: 35 },
        totalScore: 70,
        letterGrade: "C-",
        comment: "Repeat",
        reconciledScore: null,
        recheckCompleted: false,
        gradedAt: "2026-12-24T00:05:00.000Z",
      },
      // Student 1: 45+45=90, repeat 35+35=70, custom reconciled to 80 (no matching breakdown -> blank cells)
      {
        slotIndex: 1,
        submissionKey: subs[1].externalKey,
        isSilentAnchor: false,
        criterionScores: { c1: 45, c2: 45 },
        totalScore: 90,
        letterGrade: "A-",
        comment: "Original",
        reconciledScore: 80,
        recheckCompleted: false,
        gradedAt: "2026-12-24T00:01:00.000Z",
      },
      {
        slotIndex: 4,
        submissionKey: subs[1].externalKey,
        isSilentAnchor: true,
        criterionScores: { c1: 35, c2: 35 },
        totalScore: 70,
        letterGrade: "C-",
        comment: "Repeat",
        reconciledScore: null,
        recheckCompleted: false,
        gradedAt: "2026-12-24T00:06:00.000Z",
      },
      // Student 2: normal un-reconciled grade 40+42=82
      {
        slotIndex: 2,
        submissionKey: subs[2].externalKey,
        isSilentAnchor: false,
        criterionScores: { c1: 40, c2: 42 },
        totalScore: 82,
        letterGrade: "B-",
        comment: "Steady",
        reconciledScore: null,
        recheckCompleted: false,
        gradedAt: "2026-12-24T00:02:00.000Z",
      },
    ];

    const csv = exportCanvasCsv(subs, grades, twoCritRubric);
    const lines = csv.trim().split("\n");
    expect(lines).toHaveLength(4);

    // Simple RFC-4180 parser for test assertions
    const parseRow = (line: string): string[] => {
      const cols: string[] = [];
      let cur = "";
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQ) {
          if (ch === '"' && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else if (ch === '"') {
            inQ = false;
          } else {
            cur += ch;
          }
        } else if (ch === '"') {
          inQ = true;
        } else if (ch === ",") {
          cols.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      cols.push(cur);
      return cols;
    };

    const dataRows = lines.slice(1).map(parseRow);
    // Columns: 0=Student, 1=ID, 2=SIS, 3=Filename, 4=Final Score, 5=Letter, 6=Reconciled, 7=c1, 8=c2, 9=Comments
    const row0 = dataRows.find((r) => r[1] === subs[0].studentId)!;
    expect([row0[4], row0[7], row0[8]]).toEqual(["70", "35", "35"]);

    const row1 = dataRows.find((r) => r[1] === subs[1].studentId)!;
    expect([row1[4], row1[7], row1[8]]).toEqual(["80", "", ""]);

    // For every row with criterion scores, they must add up to the final score
    for (const r of dataRows) {
      const finalScore = Number(r[4]);
      const critCells = [r[7], r[8]];
      const hasCriteria = critCells.some((c) => c !== "");
      if (hasCriteria) {
        const sum = critCells.reduce((acc, c) => acc + Number(c), 0);
        expect(sum).toBe(finalScore);
      }
    }
  });
});
