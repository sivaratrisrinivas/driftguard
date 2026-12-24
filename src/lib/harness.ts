import type {
  CriterionDiff,
  DriftEventRecord,
  DriftGuardSession,
  GradeRecord,
  LayoutVariantId,
  QueueSlot,
  RubricCriterion,
  SessionMode,
  SessionReport,
  SubmissionRecord,
} from "./types";

export const DRIFT_THRESHOLD_PERCENT = 10;

export const LAYOUT_VARIANTS: Record<
  LayoutVariantId,
  {
    id: LayoutVariantId;
    label: string;
    fontClass: string;
    measureClass: string;
    leadingClass: string;
    paragraphGapClass: string;
    paddingClass: string;
  }
> = {
  editorial_serif: {
    id: "editorial_serif",
    label: "Editorial Serif",
    fontClass: "font-serif text-[16.5px]",
    measureClass: "max-w-[65ch]",
    leadingClass: "leading-[1.78]",
    paragraphGapClass: "space-y-5",
    paddingClass: "px-8 py-7",
  },
  clean_sans: {
    id: "clean_sans",
    label: "Clean Sans",
    fontClass: "font-sans text-[15.5px]",
    measureClass: "max-w-[68ch]",
    leadingClass: "leading-[1.7]",
    paragraphGapClass: "space-y-4",
    paddingClass: "px-7 py-6",
  },
  academic_narrow: {
    id: "academic_narrow",
    label: "Academic Narrow",
    fontClass: "font-serif text-[15.5px]",
    measureClass: "max-w-[58ch]",
    leadingClass: "leading-[1.85]",
    paragraphGapClass: "space-y-6",
    paddingClass: "px-10 py-8",
  },
  relaxed_serif: {
    id: "relaxed_serif",
    label: "Relaxed Sans",
    fontClass: "font-sans text-[16px] tracking-[0.008em]",
    measureClass: "max-w-[62ch]",
    leadingClass: "leading-[1.82]",
    paragraphGapClass: "space-y-5",
    paddingClass: "px-9 py-7",
  },
};

const ALL_VARIANT_IDS: LayoutVariantId[] = [
  "editorial_serif",
  "clean_sans",
  "academic_narrow",
  "relaxed_serif",
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rubricMaxPoints(rubric: RubricCriterion[]): number {
  return rubric.reduce((sum, c) => sum + c.maxPoints, 0);
}

export function scoreToPercent(totalScore: number, maxPoints: number): number {
  if (maxPoints <= 0) return 0;
  return Math.round((totalScore / maxPoints) * 1000) / 10;
}

export function scoreToLetterGrade(percent: number): string {
  if (percent >= 93) return "A";
  if (percent >= 90) return "A-";
  if (percent >= 87) return "B+";
  if (percent >= 83) return "B";
  if (percent >= 80) return "B-";
  if (percent >= 77) return "C+";
  if (percent >= 73) return "C";
  if (percent >= 70) return "C-";
  if (percent >= 60) return "D";
  return "F";
}

export function scoreToMajorLetterIndex(percent: number): number {
  if (percent >= 90) return 4; // A
  if (percent >= 80) return 3; // B
  if (percent >= 70) return 2; // C
  if (percent >= 60) return 1; // D
  return 0; // F
}

export function assignAlphabeticalRanks(
  submissions: SubmissionRecord[]
): SubmissionRecord[] {
  const sorted = [...submissions].sort((a, b) => {
    const byName = a.studentName.localeCompare(b.studentName, "en", {
      sensitivity: "base",
    });
    if (byName !== 0) return byName;
    return a.studentId.localeCompare(b.studentId);
  });
  const rankMap = new Map<string, number>();
  sorted.forEach((s, idx) => rankMap.set(s.externalKey, idx + 1));
  return submissions.map((s) => ({
    ...s,
    alphabeticalRank: rankMap.get(s.externalKey) ?? 1,
  }));
}

export function pickMutatedVariant(
  excluded: LayoutVariantId[],
  rng: () => number
): LayoutVariantId {
  const candidates = ALL_VARIANT_IDS.filter((v) => !excluded.includes(v));
  if (candidates.length === 0) return "academic_narrow";
  return candidates[Math.floor(rng() * candidates.length)];
}

export function buildQueue(
  submissions: SubmissionRecord[],
  mode: SessionMode,
  seed?: number
): { submissions: SubmissionRecord[]; queueOrder: QueueSlot[] } {
  const ranked = assignAlphabeticalRanks(submissions);
  const rng =
    seed !== undefined
      ? mulberry32(seed)
      : mulberry32(Math.floor(Math.random() * 0xffffffff));

  // Fisher-Yates shuffle to eliminate alphabetical bias
  const shuffled = [...ranked];
  const shuffleOnce = () => {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
  };
  shuffleOnce();

  // Guarantee non-identity order for stacks of 4+
  if (shuffled.length >= 4) {
    const isAlphabetical = shuffled.every(
      (s, idx) => s.alphabeticalRank === idx + 1
    );
    if (isAlphabetical) {
      shuffleOnce();
      if (shuffled.every((s, idx) => s.alphabeticalRank === idx + 1)) {
        [shuffled[0], shuffled[shuffled.length - 1]] = [
          shuffled[shuffled.length - 1],
          shuffled[0],
        ];
      }
    }
  }

  // Base slots
  const baseSlots: Omit<QueueSlot, "slotIndex" | "blindLabel">[] = shuffled.map(
    (sub, idx) => ({
      submissionKey: sub.externalKey,
      isSilentAnchor: false,
      layoutVariant: idx % 2 === 0 ? "editorial_serif" : "clean_sans",
    })
  );

  // Silent Anchor Injection
  if (shuffled.length >= 2) {
    if (mode === "fast_track") {
      // Pick 1 paper from the first 3 graded papers (indices 0..2)
      const poolSize = Math.min(3, shuffled.length);
      const anchorSourceIdx = Math.floor(rng() * poolSize);
      const source = baseSlots[anchorSourceIdx];
      const insertAt = Math.min(4, baseSlots.length); // 1-based position #5
      const mutatedVariant = pickMutatedVariant([source.layoutVariant], rng);
      baseSlots.splice(insertAt, 0, {
        submissionKey: source.submissionKey,
        isSilentAnchor: true,
        anchorOfSlotIndex: anchorSourceIdx,
        layoutVariant: mutatedVariant,
      });
    } else {
      // Full stack: pick 1 paper from first 5 graded, re-inject at ~#15 and ~#28
      const poolSize = Math.min(5, shuffled.length);
      const anchorSourceIdx = Math.floor(rng() * poolSize);
      const source = baseSlots[anchorSourceIdx];

      const firstInsert = Math.min(14, baseSlots.length); // 1-based #15
      const variant1 = pickMutatedVariant([source.layoutVariant], rng);
      baseSlots.splice(firstInsert, 0, {
        submissionKey: source.submissionKey,
        isSilentAnchor: true,
        anchorOfSlotIndex: anchorSourceIdx,
        layoutVariant: variant1,
      });

      if (shuffled.length >= 8) {
        const secondInsert = Math.min(27, baseSlots.length); // 1-based #28 (or end for 25-essay stack -> #27)
        const variant2 = pickMutatedVariant(
          [source.layoutVariant, variant1],
          rng
        );
        baseSlots.splice(secondInsert, 0, {
          submissionKey: source.submissionKey,
          isSilentAnchor: true,
          anchorOfSlotIndex: anchorSourceIdx,
          layoutVariant: variant2,
        });
      }
    }
  }

  const total = baseSlots.length;
  const queueOrder: QueueSlot[] = baseSlots.map((slot, idx) => ({
    ...slot,
    slotIndex: idx,
    blindLabel: `Paper #${String(idx + 1).padStart(2, "0")} of ${total}`,
  }));

  return { submissions: ranked, queueOrder };
}

export interface AgreedScoreResult {
  score: number;
  letterGrade: string;
  criterionScores: Record<string, number> | null;
  sourceSlotIndex: number;
}

/**
 * Returns a paper's current agreed score and matching criterion breakdown (if any).
 * - With no reconciledScore, uses the original (non-anchor) grade.
 * - Otherwise uses the original or an earlier repeat whose totalScore equals the
 *   agreed score, preferring the original.
 * - Never includes excludeSlotIndex (e.g., the repeat currently being graded).
 * - If no grade matches the agreed score, returns criterionScores: null.
 */
export function getAgreedScore(params: {
  submissionKey: string;
  allGrades: GradeRecord[];
  rubric: RubricCriterion[];
  excludeSlotIndex?: number;
}): AgreedScoreResult | null {
  const { submissionKey, allGrades, rubric, excludeSlotIndex } = params;
  const maxPts = rubricMaxPoints(rubric);

  const candidates = allGrades.filter(
    (g) =>
      g.submissionKey === submissionKey &&
      (excludeSlotIndex === undefined || g.slotIndex !== excludeSlotIndex)
  );
  const original = candidates.find((g) => !g.isSilentAnchor);
  if (!original) return null;

  if (original.reconciledScore === null) {
    return {
      score: original.totalScore,
      letterGrade: original.letterGrade,
      criterionScores: original.criterionScores,
      sourceSlotIndex: original.slotIndex,
    };
  }

  const agreed = original.reconciledScore;
  const agreedLetter = scoreToLetterGrade(scoreToPercent(agreed, maxPts));

  if (original.totalScore === agreed) {
    return {
      score: agreed,
      letterGrade: agreedLetter,
      criterionScores: original.criterionScores,
      sourceSlotIndex: original.slotIndex,
    };
  }

  const matchingRepeat = candidates
    .filter((g) => g.isSilentAnchor && g.totalScore === agreed)
    .sort((a, b) => a.slotIndex - b.slotIndex)[0];

  if (matchingRepeat) {
    return {
      score: agreed,
      letterGrade: agreedLetter,
      criterionScores: matchingRepeat.criterionScores,
      sourceSlotIndex: matchingRepeat.slotIndex,
    };
  }

  return {
    score: agreed,
    letterGrade: agreedLetter,
    criterionScores: null,
    sourceSlotIndex: original.slotIndex,
  };
}

export function evaluateDrift(params: {
  earlierGrade: GradeRecord;
  anchorGrade: GradeRecord;
  rubric: RubricCriterion[];
  allGrades: GradeRecord[];
  eventId?: string;
}): DriftEventRecord | null {
  const { earlierGrade, anchorGrade, rubric, allGrades } = params;
  const maxPts = rubricMaxPoints(rubric);

  const agreed =
    getAgreedScore({
      submissionKey: anchorGrade.submissionKey,
      allGrades,
      rubric,
      excludeSlotIndex: anchorGrade.slotIndex,
    }) ?? {
      score: earlierGrade.reconciledScore ?? earlierGrade.totalScore,
      letterGrade: earlierGrade.letterGrade,
      criterionScores:
        earlierGrade.reconciledScore === null ||
        earlierGrade.reconciledScore === earlierGrade.totalScore
          ? earlierGrade.criterionScores
          : null,
      sourceSlotIndex: earlierGrade.slotIndex,
    };

  const earlierPct = scoreToPercent(agreed.score, maxPts);
  const anchorPct = scoreToPercent(anchorGrade.totalScore, maxPts);
  const percentDiff = Math.abs(anchorPct - earlierPct);
  const letterSteps = Math.abs(
    scoreToMajorLetterIndex(anchorPct) - scoreToMajorLetterIndex(earlierPct)
  );

  // Trigger threshold: >= DRIFT_THRESHOLD_PERCENT percentage points only (letter change is informational)
  if (percentDiff < DRIFT_THRESHOLD_PERCENT) {
    return null;
  }

  const criterionDiffs: CriterionDiff[] = agreed.criterionScores
    ? rubric.map((c) => {
        const e = agreed.criterionScores![c.id] ?? 0;
        const a = anchorGrade.criterionScores[c.id] ?? 0;
        return {
          criterionId: c.id,
          criterionName: c.name,
          maxPoints: c.maxPoints,
          earlierScore: e,
          anchorScore: a,
          delta: Math.round((a - e) * 10) / 10,
        };
      })
    : [];

  // Candidate drift window: up to 8 most recent non-anchor graded papers strictly before this anchor
  const windowSlots = allGrades
    .filter(
      (g) =>
        !g.isSilentAnchor &&
        g.slotIndex < anchorGrade.slotIndex &&
        g.slotIndex !== earlierGrade.slotIndex
    )
    .sort((a, b) => b.slotIndex - a.slotIndex)
    .slice(0, 8)
    .map((g) => g.slotIndex)
    .sort((a, b) => a - b);

  return {
    id: params.eventId ?? crypto.randomUUID(),
    submissionKey: anchorGrade.submissionKey,
    earlierSlotIndex: agreed.sourceSlotIndex,
    anchorSlotIndex: anchorGrade.slotIndex,
    earlierScore: agreed.score,
    earlierLetter: agreed.letterGrade,
    anchorScore: anchorGrade.totalScore,
    anchorLetter: anchorGrade.letterGrade,
    scoreDelta: Math.round((anchorGrade.totalScore - agreed.score) * 10) / 10,
    letterGradeSteps: letterSteps,
    criterionDiffs,
    resolution: null,
    reconciledScore: null,
    flaggedWindowSlots: windowSlots,
    triggeredAt: new Date().toISOString(),
    resolvedAt: null,
  };
}

export function submitGradeToSession(
  session: DriftGuardSession,
  input: {
    criterionScores: Record<string, number>;
    comment: string;
    gradedAt?: string;
    eventId?: string;
  }
): {
  nextSession: DriftGuardSession;
  grade: GradeRecord;
  driftEvent: DriftEventRecord | null;
} {
  if (session.isLocked) {
    throw new Error(
      "Queue is locked by the Backpressure Gate. Complete recalibration before scoring the next paper."
    );
  }
  const slot = session.queueOrder[session.currentIndex];
  if (!slot) {
    throw new Error("All papers in this queue have already been graded.");
  }

  const maxPts = rubricMaxPoints(session.rubric);
  const totalScore =
    Math.round(
      session.rubric.reduce(
        (sum, c) => sum + (input.criterionScores[c.id] ?? 0),
        0
      ) * 10
    ) / 10;
  const pct = scoreToPercent(totalScore, maxPts);
  const letterGrade = scoreToLetterGrade(pct);

  const grade: GradeRecord = {
    slotIndex: slot.slotIndex,
    submissionKey: slot.submissionKey,
    isSilentAnchor: slot.isSilentAnchor,
    criterionScores: { ...input.criterionScores },
    totalScore,
    letterGrade,
    comment: input.comment.trim(),
    reconciledScore: null,
    recheckCompleted: false,
    gradedAt: input.gradedAt ?? new Date().toISOString(),
  };

  const nextGrades = [
    ...session.grades.filter((g) => g.slotIndex !== slot.slotIndex),
    grade,
  ].sort((a, b) => a.slotIndex - b.slotIndex);

  let driftEvent: DriftEventRecord | null = null;
  if (slot.isSilentAnchor) {
    const earlierGrade = nextGrades.find(
      (g) =>
        !g.isSilentAnchor && g.submissionKey === slot.submissionKey
    );
    if (earlierGrade) {
      driftEvent = evaluateDrift({
        earlierGrade,
        anchorGrade: grade,
        rubric: session.rubric,
        allGrades: nextGrades,
        eventId: input.eventId,
      });
    }
  }

  const now = new Date().toISOString();
  if (driftEvent) {
    // Pause & lock the queue immediately
    const nextSession: DriftGuardSession = {
      ...session,
      grades: nextGrades,
      driftEvents: [...session.driftEvents, driftEvent],
      isLocked: true,
      pendingDriftEventId: driftEvent.id,
      updatedAt: now,
    };
    return { nextSession, grade, driftEvent };
  }

  const nextIndex = session.currentIndex + 1;
  const isComplete = nextIndex >= session.queueOrder.length;
  const nextSession: DriftGuardSession = {
    ...session,
    grades: nextGrades,
    currentIndex: nextIndex,
    completedAt: isComplete ? now : session.completedAt,
    updatedAt: now,
  };
  return { nextSession, grade, driftEvent: null };
}

export function resolveBackpressureGate(
  session: DriftGuardSession,
  input: {
    eventId: string;
    resolution: "keep_earlier" | "keep_newer" | "reconciled";
    customReconciledScore?: number;
    flagDriftWindow: boolean;
  }
): DriftGuardSession {
  const event = session.driftEvents.find((e) => e.id === input.eventId);
  if (!event) {
    throw new Error(`Drift event ${input.eventId} not found.`);
  }

  const maxPts = rubricMaxPoints(session.rubric);
  let finalScore = event.earlierScore;
  if (input.resolution === "keep_newer") {
    finalScore = event.anchorScore;
  } else if (input.resolution === "reconciled") {
    const raw =
      input.customReconciledScore ??
      Math.round(((event.earlierScore + event.anchorScore) / 2) * 10) / 10;
    finalScore = Math.max(0, Math.min(maxPts, Math.round(raw * 10) / 10));
  }

  const now = new Date().toISOString();
  const updatedEvents = session.driftEvents.map((e) =>
    e.id === input.eventId
      ? {
          ...e,
          resolution: input.resolution,
          reconciledScore: finalScore,
          resolvedAt: now,
        }
      : e
  );

  // Update the canonical (non-anchor) paper's reconciled score
  const updatedGrades = session.grades.map((g) =>
    !g.isSilentAnchor && g.submissionKey === event.submissionKey
      ? {
          ...g,
          reconciledScore: finalScore,
          letterGrade: scoreToLetterGrade(scoreToPercent(finalScore, maxPts)),
        }
      : g
  );

  const nextFlagged = input.flagDriftWindow
    ? Array.from(
        new Set([...session.flaggedSlotIndices, ...event.flaggedWindowSlots])
      ).sort((a, b) => a - b)
    : session.flaggedSlotIndices;

  const nextIndex = session.currentIndex + 1;
  const isComplete = nextIndex >= session.queueOrder.length;

  return {
    ...session,
    grades: updatedGrades,
    driftEvents: updatedEvents,
    isLocked: false,
    pendingDriftEventId: null,
    flaggedSlotIndices: nextFlagged,
    currentIndex: nextIndex,
    completedAt: isComplete ? now : session.completedAt,
    updatedAt: now,
  };
}

function escapeCsvCell(value: string | number): string {
  let str = String(value);
  // Neutralize CSV formula injection if leading character is =, +, -, @
  if (/^[=+\-@]/.test(str)) {
    str = "'" + str;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCanvasCsv(
  submissions: SubmissionRecord[],
  grades: GradeRecord[],
  rubric: RubricCriterion[]
): string {
  const maxPts = rubricMaxPoints(rubric);
  // Map ONLY canonical (non-anchor) grades by submissionKey
  const canonicalGrades = new Map<string, GradeRecord>();
  for (const g of grades) {
    if (!g.isSilentAnchor) {
      canonicalGrades.set(g.submissionKey, g);
    }
  }

  // Sort alphabetically by student name as Canvas expects
  const sortedSubs = [...submissions].sort((a, b) =>
    a.studentName.localeCompare(b.studentName, "en", { sensitivity: "base" })
  );

  const header = [
    "Student",
    "ID",
    "SIS User ID",
    "Original Filename",
    `Final Score (/${maxPts})`,
    "Letter Grade",
    "Reconciled",
    ...rubric.map((c) => `${c.name} (/${c.maxPoints})`),
    "Grader Comments",
  ];

  const rows = [header.map(escapeCsvCell).join(",")];
  for (const sub of sortedSubs) {
    const g = canonicalGrades.get(sub.externalKey);
    const agreed = getAgreedScore({
      submissionKey: sub.externalKey,
      allGrades: grades,
      rubric,
    });
    const finalScore = agreed !== null ? agreed.score : "";
    const letter = agreed !== null ? agreed.letterGrade : "";
    const reconciled =
      g !== undefined && g.reconciledScore !== null ? "Yes" : "No";

    const row = [
      sub.studentName,
      sub.studentId,
      sub.studentId,
      sub.originalFilename,
      finalScore,
      letter,
      reconciled,
      ...rubric.map((c) =>
        agreed && agreed.criterionScores
          ? (agreed.criterionScores[c.id] ?? 0)
          : ""
      ),
      g ? g.comment : "",
    ];
    rows.push(row.map(escapeCsvCell).join(","));
  }

  return rows.join("\n");
}

function spearmanRho(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  let sumD2 = 0;
  for (let i = 0; i < n; i++) {
    const d = xs[i] - ys[i];
    sumD2 += d * d;
  }
  const rho = 1 - (6 * sumD2) / (n * (n * n - 1));
  return Math.round(rho * 1000) / 1000;
}

export function computeSessionReport(session: DriftGuardSession): SessionReport {
  const subMap = new Map(session.submissions.map((s) => [s.externalKey, s]));
  const gateAnchorSlots = new Set(
    session.driftEvents.map((e) => e.anchorSlotIndex)
  );
  const flaggedSet = new Set(session.flaggedSlotIndices);

  const canonicalGrades = session.grades.filter((g) => !g.isSilentAnchor);
  const anchorGrades = session.grades.filter((g) => g.isSilentAnchor);

  const scores = canonicalGrades.map((g) => g.reconciledScore ?? g.totalScore);
  const meanScore =
    scores.length > 0
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      : 0;

  // Self-consistency delta across all scored silent anchors
  const deltas: number[] = [];
  for (const ag of anchorGrades) {
    const earlier = canonicalGrades.find(
      (g) => g.submissionKey === ag.submissionKey
    );
    if (earlier) {
      deltas.push(Math.abs(ag.totalScore - earlier.totalScore));
    }
  }
  const meanSelfConsistencyDelta =
    deltas.length > 0
      ? Math.round((deltas.reduce((a, b) => a + b, 0) / deltas.length) * 10) / 10
      : null;

  // Linear regression slope of score over queue position (per 10 papers)
  const ordered = [...session.grades].sort((a, b) => a.slotIndex - b.slotIndex);
  let driftSlopePer10Papers = 0;
  if (ordered.length >= 2) {
    const n = ordered.length;
    const meanX = ordered.reduce((s, g) => s + g.slotIndex, 0) / n;
    const meanY = ordered.reduce((s, g) => s + g.totalScore, 0) / n;
    let num = 0;
    let den = 0;
    for (const g of ordered) {
      num += (g.slotIndex - meanX) * (g.totalScore - meanY);
      den += (g.slotIndex - meanX) * (g.slotIndex - meanX);
    }
    const slopePerPaper = den > 0 ? num / den : 0;
    driftSlopePer10Papers = Math.round(slopePerPaper * 10 * 100) / 100;
  }

  // Alphabetical rank vs blind queue position (for canonical slots)
  const canonicalSlots = session.queueOrder.filter((s) => !s.isSilentAnchor);
  const alphaRanks = canonicalSlots.map(
    (s) => subMap.get(s.submissionKey)?.alphabeticalRank ?? 1
  );
  const blindRanks = canonicalSlots.map((_, idx) => idx + 1);
  const alphabeticalSpearmanRho = spearmanRho(alphaRanks, blindRanks);

  const scoreSeries = ordered.map((g) => ({
    slotIndex: g.slotIndex,
    blindNumber: g.slotIndex + 1,
    score: g.totalScore,
    isSilentAnchor: g.isSilentAnchor,
    triggeredGate: gateAnchorSlots.has(g.slotIndex),
    flagged: flaggedSet.has(g.slotIndex),
  }));

  const flaggedPapers = session.flaggedSlotIndices
    .map((slotIdx) => {
      const slot = session.queueOrder.find((s) => s.slotIndex === slotIdx);
      const grade = session.grades.find((g) => g.slotIndex === slotIdx);
      if (!slot || !grade) return null;
      const sub = subMap.get(slot.submissionKey);
      return {
        slotIndex: slotIdx,
        blindLabel: slot.blindLabel,
        submissionKey: slot.submissionKey,
        studentName: sub?.studentName ?? "Unknown",
        studentId: sub?.studentId ?? "",
        currentScore: grade.reconciledScore ?? grade.totalScore,
        letterGrade: grade.letterGrade,
        recheckCompleted: grade.recheckCompleted,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    totalUniquePapers: session.submissions.length,
    gradedUniquePapers: canonicalGrades.length,
    anchorChecksRun: anchorGrades.length,
    driftGatesTriggered: session.driftEvents.length,
    meanScore,
    meanSelfConsistencyDelta,
    driftSlopePer10Papers,
    alphabeticalSpearmanRho,
    scoreSeries,
    flaggedPapers,
  };
}
