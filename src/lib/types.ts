export type SessionMode = "fast_track" | "full_stack";

export type LayoutVariantId =
  | "editorial_serif"
  | "clean_sans"
  | "academic_narrow"
  | "relaxed_serif";

export interface RubricCriterion {
  id: string;
  name: string;
  maxPoints: number;
  anchors: {
    high: string;
    mid: string;
    low: string;
  };
}

export interface SubmissionRecord {
  id?: string;
  externalKey: string;
  originalFilename: string;
  studentName: string;
  studentId: string;
  alphabeticalRank: number;
  cleanedText: string;
  strippedHeaders: string[];
  wordCount: number;
  nameConfirmed?: boolean;
  rawText?: string;
}

export interface QueueSlot {
  slotIndex: number;
  submissionKey: string;
  blindLabel: string;
  isSilentAnchor: boolean;
  anchorOfSlotIndex?: number;
  layoutVariant: LayoutVariantId;
}

export interface GradeRecord {
  slotIndex: number;
  submissionKey: string;
  isSilentAnchor: boolean;
  criterionScores: Record<string, number>;
  totalScore: number;
  letterGrade: string;
  comment: string;
  reconciledScore: number | null;
  recheckCompleted: boolean;
  gradedAt: string;
}

export interface CriterionDiff {
  criterionId: string;
  criterionName: string;
  maxPoints: number;
  earlierScore: number;
  anchorScore: number;
  delta: number;
}

export interface DriftEventRecord {
  id: string;
  submissionKey: string;
  earlierSlotIndex: number;
  anchorSlotIndex: number;
  earlierScore: number;
  earlierLetter: string;
  anchorScore: number;
  anchorLetter: string;
  scoreDelta: number;
  letterGradeSteps: number;
  criterionDiffs: CriterionDiff[];
  resolution: "keep_earlier" | "keep_newer" | "reconciled" | null;
  reconciledScore: number | null;
  flaggedWindowSlots: number[];
  triggeredAt: string;
  resolvedAt: string | null;
}

export interface DriftGuardSession {
  id?: string;
  sessionToken: string;
  ownerToken: string;
  title: string;
  mode: SessionMode;
  rubric: RubricCriterion[];
  submissions: SubmissionRecord[];
  queueOrder: QueueSlot[];
  grades: GradeRecord[];
  driftEvents: DriftEventRecord[];
  currentIndex: number;
  isLocked: boolean;
  pendingDriftEventId: string | null;
  flaggedSlotIndices: number[];
  elapsedSeconds: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionSummary {
  id?: string;
  sessionToken: string;
  title: string;
  mode: SessionMode;
  currentIndex: number;
  totalSlots: number;
  isLocked: boolean;
  completedAt: string | null;
  updatedAt: string;
  source: "cloud" | "local";
}

export interface SessionReport {
  totalUniquePapers: number;
  gradedUniquePapers: number;
  anchorChecksRun: number;
  driftGatesTriggered: number;
  meanScore: number;
  meanSelfConsistencyDelta: number | null;
  driftSlopePer10Papers: number;
  alphabeticalSpearmanRho: number;
  scoreSeries: {
    slotIndex: number;
    blindNumber: number;
    score: number;
    isSilentAnchor: boolean;
    triggeredGate: boolean;
    flagged: boolean;
  }[];
  flaggedPapers: {
    slotIndex: number;
    blindLabel: string;
    submissionKey: string;
    studentName: string;
    studentId: string;
    currentScore: number;
    letterGrade: string;
    recheckCompleted: boolean;
  }[];
}
