"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Cloud,
  HardDrive,
  Clock,
  Share2,
  Check,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import type { DriftGuardSession } from "@/lib/types";
import {
  LAYOUT_VARIANTS,
  rubricMaxPoints,
  scoreToLetterGrade,
  scoreToPercent,
} from "@/lib/harness";

interface GradingViewProps {
  session: DriftGuardSession;
  syncStatus: "cloud" | "local" | "syncing";
  onSubmitGrade: (
    criterionScores: Record<string, number>,
    comment: string
  ) => Promise<void>;
  onOpenReport: () => void;
  onExitToSetup: () => void;
}

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function GradingView({
  session,
  syncStatus,
  onSubmitGrade,
  onOpenReport,
  onExitToSetup,
}: GradingViewProps) {
  const slot = session.queueOrder[session.currentIndex];
  const submission = useMemo(
    () =>
      slot
        ? session.submissions.find((s) => s.externalKey === slot.submissionKey)
        : undefined,
    [session.submissions, slot]
  );

  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showBaselineAnchor, setShowBaselineAnchor] = useState(false);

  // Initialize midpoint-high defaults cleanly when moving to a new slot
  useEffect(() => {
    const initial: Record<string, number> = {};
    for (const c of session.rubric) {
      initial[c.id] = Math.round(c.maxPoints * 0.8);
    }
    setScores(initial);
    setComment("");
  }, [session.currentIndex, session.rubric]);

  // Paper #01 reference anchor (grader's own baseline)
  const firstGrade = useMemo(
    () => session.grades.find((g) => g.slotIndex === 0),
    [session.grades]
  );
  const firstSub = useMemo(
    () =>
      firstGrade
        ? session.submissions.find(
            (s) => s.externalKey === firstGrade.submissionKey
          )
        : undefined,
    [firstGrade, session.submissions]
  );

  if (!slot || !submission) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <h2 className="font-serif text-3xl text-[#1A1917]">
          All papers graded.
        </h2>
        <p className="mt-2 text-sm text-[#64605A]">
          Open your Session Drift Report to review consistency and export your
          Canvas-ready CSV.
        </p>
        <button
          type="button"
          onClick={onOpenReport}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1A1917] px-5 py-3 text-sm font-medium text-[#FAF8F5]"
        >
          <BarChart3 className="h-4 w-4" />
          Open Session Drift Report
        </button>
      </div>
    );
  }

  const maxPts = rubricMaxPoints(session.rubric);
  const currentTotal = session.rubric.reduce(
    (sum, c) => sum + (scores[c.id] ?? 0),
    0
  );
  const currentPct = scoreToPercent(currentTotal, maxPts);
  const currentLetter = scoreToLetterGrade(currentPct);
  const variant = LAYOUT_VARIANTS[slot.layoutVariant];
  const progressPct = Math.round(
    (session.currentIndex / session.queueOrder.length) * 100
  );

  const paragraphs = submission.cleanedText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  function copyShareLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/?session=${encodeURIComponent(session.sessionToken)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleSubmit() {
    if (submitting || session.isLocked) return;
    setSubmitting(true);
    try {
      await onSubmitGrade(scores, comment);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      {/* Top Minimal Harness Bar */}
      <header className="sticky top-0 z-20 border-b border-[#E6E1D8] bg-[#FAF8F5]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitToSetup}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#64605A] hover:bg-[#EFECE6] hover:text-[#1A1917]"
              title="Back to setup"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="font-serif text-sm font-semibold text-[#1A1917]">
                DriftGuard
              </span>
            </button>
            <span className="text-[#D8D1C5]">|</span>
            <span className="font-mono text-xs font-semibold text-[#1A1917]">
              {slot.blindLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[#64605A]">
              <Clock className="h-3.5 w-3.5" />
              {formatClock(session.elapsedSeconds)}
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-[#E6E1D8] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#64605A]">
              {syncStatus === "cloud" ? (
                <>
                  <Cloud className="h-3 w-3 text-[#2D5A47]" /> Synced
                </>
              ) : syncStatus === "syncing" ? (
                <>
                  <Cloud className="h-3 w-3 animate-pulse text-[#64605A]" />{" "}
                  Saving…
                </>
              ) : (
                <>
                  <HardDrive className="h-3 w-3" /> Local
                </>
              )}
            </span>

            <button
              type="button"
              onClick={copyShareLink}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E1D8] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1917] hover:bg-[#FAF8F5]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#2D5A47]" /> Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#64605A]" /> Share
                </>
              )}
            </button>

            {session.grades.length > 0 && (
              <button
                type="button"
                onClick={onOpenReport}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E6E1D8] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1917] hover:border-[#1A1917]"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#64605A]" />
                <span>Report ({session.grades.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Slim progress hairline */}
        <div className="h-[2px] w-full bg-[#EFECE6]">
          <div
            className="h-full bg-[#1A1917] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Two-Column Grading Workspace */}
      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:py-8">
        {/* Left: Blind Submission Sheet */}
        <article className="min-w-0 lg:col-span-7">
          <div className="rounded-2xl border border-[#E6E1D8] bg-white shadow-[0_1px_4px_rgba(26,25,23,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-6 py-3.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#1A1917]">
                  {slot.blindLabel}
                </span>
                <span className="text-xs text-[#64605A]">·</span>
                <span className="font-mono text-xs text-[#64605A]">
                  {submission.wordCount} words
                </span>
              </div>
              <span className="rounded-full bg-[#F4F1EB] px-2.5 py-0.5 text-[11px] font-medium text-[#64605A]">
                Blind · Names &amp; IDs stripped
              </span>
            </div>

            {/* Paper Body — applies non-semantic LayoutVariant */}
            <div className={`${variant.paddingClass} text-[#1A1917]`}>
              <div
                className={`mx-auto ${variant.measureClass} ${variant.fontClass} ${variant.leadingClass} ${variant.paragraphGapClass}`}
              >
                {paragraphs.map((para, i) => (
                  <p key={i} className="whitespace-pre-line">
                    {para}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </article>

        {/* Right: Live Goal Recitation + Rubric Sliders */}
        <aside className="min-w-0 lg:col-span-5">
          <div className="space-y-4 lg:sticky lg:top-20">
            {/* Optional Paper #01 Anchor Reference */}
            {firstGrade && firstSub && session.currentIndex > 0 && (
              <div className="rounded-xl border border-[#E6E1D8] bg-white">
                <button
                  type="button"
                  onClick={() => setShowBaselineAnchor((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-[#64605A] hover:text-[#1A1917]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-[#2D5A47]" />
                    <span>
                      Your Paper #01 Baseline Anchor (
                      <span className="font-mono font-semibold text-[#1A1917]">
                        {firstGrade.totalScore} {firstGrade.letterGrade}
                      </span>
                      )
                    </span>
                  </span>
                  {showBaselineAnchor ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {showBaselineAnchor && (
                  <div className="border-t border-[#EFECE6] px-4 py-3 text-xs leading-relaxed text-[#64605A]">
                    <p className="line-clamp-3 font-serif text-[#1A1917]">
                      “{firstSub.cleanedText.slice(0, 220)}…”
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Live Goal Recitation & Sliders Card */}
            <div className="rounded-2xl border border-[#E6E1D8] bg-white p-5 shadow-[0_1px_4px_rgba(26,25,23,0.04)]">
              <div className="mb-4 flex items-baseline justify-between border-b border-[#EFECE6] pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64605A]">
                    Live Goal Recitation
                  </p>
                  <h2 className="text-sm font-medium text-[#1A1917]">
                    Rubric Standard Pinned Above Each Slider
                  </h2>
                </div>
                <div className="text-right">
                  <span className="font-mono text-2xl font-semibold text-[#1A1917]">
                    {currentTotal}
                  </span>
                  <span className="font-mono text-xs text-[#64605A]">
                    /{maxPts}
                  </span>
                  <span className="ml-2 rounded-md bg-[#F4F1EB] px-2 py-0.5 font-mono text-xs font-semibold text-[#1A1917]">
                    {currentLetter}
                  </span>
                </div>
              </div>

              <div className="space-y-5">
                {session.rubric.map((c) => {
                  const val = scores[c.id] ?? 0;
                  const ratio = c.maxPoints > 0 ? val / c.maxPoints : 0;
                  const activeBand =
                    ratio >= 0.85 ? "high" : ratio >= 0.65 ? "mid" : "low";
                  const activeAnchor = c.anchors[activeBand];

                  return (
                    <div key={c.id} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <label
                          htmlFor={`slider-${c.id}`}
                          className="text-sm font-medium text-[#1A1917]"
                        >
                          {c.name}
                        </label>
                        <span className="font-mono text-xs font-semibold text-[#1A1917]">
                          {val} / {c.maxPoints}
                        </span>
                      </div>

                      {/* Pinned active anchor excerpt right above the slider */}
                      <div className="rounded-lg border border-[#EFECE6] bg-[#FAF8F5] px-3 py-2 text-xs leading-snug text-[#4E4A44]">
                        <span className="mr-1.5 inline-block rounded bg-[#1A1917]/8 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#1A1917]">
                          {activeBand}
                        </span>
                        {activeAnchor}
                      </div>

                      <input
                        id={`slider-${c.id}`}
                        type="range"
                        min={0}
                        max={c.maxPoints}
                        step={1}
                        value={val}
                        onChange={(e) =>
                          setScores((prev) => ({
                            ...prev,
                            [c.id]: Number(e.target.value),
                          }))
                        }
                        className="dg-slider"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Brief Grader Note */}
              <div className="mt-5 border-t border-[#EFECE6] pt-4">
                <label
                  htmlFor="grader-comment"
                  className="mb-1 block text-xs font-medium text-[#64605A]"
                >
                  Brief Note (exported to Canvas CSV)
                </label>
                <textarea
                  id="grader-comment"
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Optional concise feedback for this submission…"
                  className="w-full rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1A1917] placeholder:text-[#9A948A] focus:border-[#1A1917] focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={submitting || session.isLocked}
                onClick={() => void handleSubmit()}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A1917] px-5 py-3 text-sm font-medium text-[#FAF8F5] transition hover:bg-[#2E2C29] disabled:opacity-40"
              >
                <span>
                  {submitting
                    ? "Saving Score…"
                    : session.currentIndex + 1 === session.queueOrder.length
                    ? "Save Final Score & Open Report"
                    : "Save Score & Next Paper"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
