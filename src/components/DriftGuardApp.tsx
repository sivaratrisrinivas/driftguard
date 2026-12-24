"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type {
  DriftGuardSession,
  RubricCriterion,
  SessionMode,
  SessionSummary,
  SubmissionRecord,
} from "@/lib/types";
import { getDemoSubmissions } from "@/data/demoStack";
import {
  buildQueue,
  resolveBackpressureGate,
  rubricMaxPoints,
  scoreToLetterGrade,
  scoreToPercent,
  submitGradeToSession,
} from "@/lib/harness";
import {
  createCloudSession,
  generateSessionToken,
  getOrCreateOwnerToken,
  listOwnerSessions,
  loadCloudSessionByToken,
  syncSessionProgress,
} from "@/lib/supabaseStore";
import SetupView from "./SetupView";
import GradingView from "./GradingView";
import BackpressureGateModal from "./BackpressureGateModal";
import ReportView from "./ReportView";

export default function DriftGuardApp() {
  const searchParams = useSearchParams();

  const [view, setView] = useState<"setup" | "grading" | "report">("setup");
  const [session, setSession] = useState<DriftGuardSession | null>(null);
  const [syncStatus, setSyncStatus] = useState<"cloud" | "local" | "syncing">(
    "cloud"
  );
  const [savedSessions, setSavedSessions] = useState<SessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const loadedTokenRef = useRef<string | null>(null);

  const refreshSavedSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await listOwnerSessions();
      setSavedSessions(list);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  // Load saved sessions + resume from ?session=<token> if present
  useEffect(() => {
    void refreshSavedSessions();
    const token = searchParams.get("session");
    if (token && loadedTokenRef.current !== token) {
      loadedTokenRef.current = token;
      void (async () => {
        const { session: loaded, source } = await loadCloudSessionByToken(token);
        if (loaded) {
          setSession(loaded);
          setSyncStatus(source);
          setView(
            loaded.currentIndex >= loaded.queueOrder.length
              ? "report"
              : "grading"
          );
        }
      })();
    }
  }, [searchParams, refreshSavedSessions]);

  // Tick elapsed grading seconds while actively grading (not locked)
  useEffect(() => {
    if (view !== "grading" || !session || session.isLocked) return;
    const timer = setInterval(() => {
      setSession((prev) =>
        prev ? { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 } : prev
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [view, session?.isLocked, session !== null]);

  async function startSession(
    title: string,
    rawSubmissions: SubmissionRecord[],
    mode: SessionMode,
    rubric: RubricCriterion[]
  ) {
    setIsStarting(true);
    try {
      const { submissions, queueOrder } = buildQueue(rawSubmissions, mode);
      const now = new Date().toISOString();
      const draft: DriftGuardSession = {
        sessionToken: generateSessionToken(),
        ownerToken: getOrCreateOwnerToken(),
        title,
        mode,
        rubric,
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

      const { session: saved, synced } = await createCloudSession(draft);
      loadedTokenRef.current = saved.sessionToken;
      setSession(saved);
      setSyncStatus(synced ? "cloud" : "local");
      setView("grading");
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?session=${encodeURIComponent(saved.sessionToken)}`);
      }
      void refreshSavedSessions();
    } finally {
      setIsStarting(false);
    }
  }

  async function handleLaunchDemo(
    mode: SessionMode,
    rubric: RubricCriterion[]
  ) {
    const demoSubs = getDemoSubmissions();
    await startSession(
      "Urban Policy 210 — Historic Core Essay Stack",
      demoSubs,
      mode,
      rubric
    );
  }

  async function handleResumeSession(token: string) {
    const { session: loaded, source } = await loadCloudSessionByToken(token);
    if (!loaded) return;
    loadedTokenRef.current = loaded.sessionToken;
    setSession(loaded);
    setSyncStatus(source);
    setView(
      loaded.currentIndex >= loaded.queueOrder.length ? "report" : "grading"
    );
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/?session=${encodeURIComponent(loaded.sessionToken)}`);
    }
  }

  async function handleSubmitGrade(
    criterionScores: Record<string, number>,
    comment: string
  ) {
    if (!session) return;
    const { nextSession, grade, driftEvent } = submitGradeToSession(session, {
      criterionScores,
      comment,
    });
    setSession(nextSession);
    if (
      !nextSession.isLocked &&
      nextSession.currentIndex >= nextSession.queueOrder.length
    ) {
      setView("report");
    }

    setSyncStatus("syncing");
    const res = await syncSessionProgress(nextSession, grade, driftEvent);
    setSyncStatus(res.synced ? "cloud" : "local");
  }

  async function handleResolveGate(input: {
    eventId: string;
    resolution: "keep_earlier" | "keep_newer" | "reconciled";
    customReconciledScore?: number;
    flagDriftWindow: boolean;
  }) {
    if (!session) return;
    const nextSession = resolveBackpressureGate(session, input);
    setSession(nextSession);
    if (nextSession.currentIndex >= nextSession.queueOrder.length) {
      setView("report");
    }

    const resolvedEvent = nextSession.driftEvents.find(
      (e) => e.id === input.eventId
    );
    const updatedCanonicalGrade = resolvedEvent
      ? nextSession.grades.find(
          (g) =>
            !g.isSilentAnchor && g.submissionKey === resolvedEvent.submissionKey
        )
      : undefined;

    setSyncStatus("syncing");
    const res = await syncSessionProgress(
      nextSession,
      updatedCanonicalGrade,
      resolvedEvent ?? null
    );
    setSyncStatus(res.synced ? "cloud" : "local");
  }

  async function handleUpdateFlaggedScore(slotIndex: number, newScore: number) {
    if (!session) return;
    const maxPts = rubricMaxPoints(session.rubric);
    const letter = scoreToLetterGrade(scoreToPercent(newScore, maxPts));
    const nextGrades = session.grades.map((g) =>
      g.slotIndex === slotIndex
        ? {
            ...g,
            reconciledScore: newScore,
            letterGrade: letter,
            recheckCompleted: true,
          }
        : g
    );
    const nextSession: DriftGuardSession = {
      ...session,
      grades: nextGrades,
      updatedAt: new Date().toISOString(),
    };
    setSession(nextSession);
    const updated = nextGrades.find((g) => g.slotIndex === slotIndex);
    setSyncStatus("syncing");
    const res = await syncSessionProgress(nextSession, updated, null);
    setSyncStatus(res.synced ? "cloud" : "local");
  }

  function handleExitToSetup() {
    loadedTokenRef.current = null;
    setView("setup");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
    void refreshSavedSessions();
  }

  if (view === "setup" || !session) {
    return (
      <SetupView
        savedSessions={savedSessions}
        loadingSessions={loadingSessions}
        onLaunchDemo={handleLaunchDemo}
        onLaunchCustom={startSession}
        onResumeSession={handleResumeSession}
        isStarting={isStarting}
      />
    );
  }

  if (view === "report") {
    return (
      <ReportView
        session={session}
        onBackToGrading={() => setView("grading")}
        onNewSession={handleExitToSetup}
        onUpdateFlaggedScore={handleUpdateFlaggedScore}
      />
    );
  }

  const pendingEvent = session.pendingDriftEventId
    ? session.driftEvents.find((e) => e.id === session.pendingDriftEventId)
    : undefined;

  const earlierGrade = pendingEvent
    ? session.grades.find((g) => g.slotIndex === pendingEvent.earlierSlotIndex)
    : undefined;
  const anchorGrade = pendingEvent
    ? session.grades.find((g) => g.slotIndex === pendingEvent.anchorSlotIndex)
    : undefined;

  return (
    <>
      <GradingView
        session={session}
        syncStatus={syncStatus}
        onSubmitGrade={handleSubmitGrade}
        onOpenReport={() => setView("report")}
        onExitToSetup={handleExitToSetup}
      />
      {session.isLocked && pendingEvent && (
        <BackpressureGateModal
          event={pendingEvent}
          earlierGrade={earlierGrade}
          anchorGrade={anchorGrade}
          rubric={session.rubric}
          onResolve={handleResolveGate}
        />
      )}
    </>
  );
}
