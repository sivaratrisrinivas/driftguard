"use client";

import { useState, useEffect } from "react";
import { AlertTriangle, Lock, Unlock, Clock, Flag } from "lucide-react";
import type { DriftEventRecord, GradeRecord, RubricCriterion } from "@/lib/types";
import { rubricMaxPoints } from "@/lib/harness";

interface BackpressureGateModalProps {
  event: DriftEventRecord;
  earlierGrade: GradeRecord | undefined;
  anchorGrade: GradeRecord | undefined;
  rubric: RubricCriterion[];
  onResolve: (input: {
    eventId: string;
    resolution: "keep_earlier" | "keep_newer" | "reconciled";
    customReconciledScore?: number;
    flagDriftWindow: boolean;
  }) => Promise<void>;
}

function formatTime(iso?: string): string {
  if (!iso) return "earlier";
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function BackpressureGateModal({
  event,
  earlierGrade,
  anchorGrade,
  rubric,
  onResolve,
}: BackpressureGateModalProps) {
  const maxPts = rubricMaxPoints(rubric);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [bypassReady, setBypassReady] = useState(false);
  const [resolution, setResolution] = useState<
    "keep_earlier" | "keep_newer" | "reconciled"
  >("keep_earlier");
  const [customScore, setCustomScore] = useState<number>(
    Math.round((event.earlierScore + event.anchorScore) / 2)
  );
  const [flagWindow, setFlagWindow] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSecondsLeft(60);
    setBypassReady(false);
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [event.id]);

  const canUnlock = secondsLeft === 0 || bypassReady;
  const deltaSign = event.scoreDelta > 0 ? "+" : "";
  const hasBreakdown = event.criterionDiffs.length > 0;

  async function handleUnlock() {
    if (!canUnlock || submitting) return;
    setSubmitting(true);
    try {
      await onResolve({
        eventId: event.id,
        resolution,
        customReconciledScore:
          resolution === "reconciled" ? customScore : undefined,
        flagDriftWindow: flagWindow,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1A1917]/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drift-gate-title"
    >
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] p-5 shadow-2xl sm:p-7">
        {/* Alert Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6E1D8] pb-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-xl bg-[#B84A27]/12 p-2.5 text-[#B84A27]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#B84A27]">
                Backpressure Gate · Queue Locked
              </p>
              <h2
                id="drift-gate-title"
                className="mt-0.5 font-serif text-2xl font-medium text-[#1A1917]"
              >
                Grading Drift Detected
              </h2>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#B84A27]/30 bg-[#B84A27]/8 px-3 py-1 font-mono text-xs font-semibold text-[#B84A27]">
            <Clock className="h-3.5 w-3.5" />
            <span>
              {secondsLeft > 0
                ? `Recalibrating · ${secondsLeft}s`
                : "60s Recalibration Complete"}
            </span>
          </div>
        </div>

        {/* Sharp Side-by-Side Comparison */}
        <div className="mt-5 rounded-xl border border-[#E6E1D8] bg-white p-4">
          <p className="text-sm leading-relaxed text-[#1A1917]">
            You scored this exact paper{" "}
            <strong className="font-mono">
              {event.earlierScore} ({event.earlierLetter})
            </strong>{" "}
            at {formatTime(earlierGrade?.gradedAt)} and{" "}
            <strong className="font-mono text-[#B84A27]">
              {event.anchorScore} ({event.anchorLetter})
            </strong>{" "}
            at {formatTime(anchorGrade?.gradedAt)}{" "}
            <span className="font-mono font-semibold text-[#B84A27]">
              (delta {deltaSign}
              {event.scoreDelta} pts
              {event.letterGradeSteps >= 1
                ? `, ${event.letterGradeSteps} letter grade${event.letterGradeSteps > 1 ? "s" : ""}`
                : ""}
              )
            </span>
            .
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#EFECE6] bg-[#FAF8F5] p-3">
              <p className="font-mono text-[11px] uppercase text-[#64605A]">
                {hasBreakdown
                  ? `Earlier · Paper #${String(event.earlierSlotIndex + 1).padStart(2, "0")}`
                  : "Your agreed score"}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1A1917]">
                {event.earlierScore}
                <span className="ml-1.5 text-sm font-medium text-[#64605A]">
                  ({event.earlierLetter})
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-[#B84A27]/30 bg-[#B84A27]/5 p-3">
              <p className="font-mono text-[11px] uppercase text-[#B84A27]">
                Re-Injected · Paper #{String(event.anchorSlotIndex + 1).padStart(2, "0")}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#B84A27]">
                {event.anchorScore}
                <span className="ml-1.5 text-sm font-medium">
                  ({event.anchorLetter})
                </span>
              </p>
            </div>
          </div>

          {/* Criterion-by-criterion diffs */}
          {hasBreakdown && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EFECE6] text-[#64605A]">
                  <th className="py-1.5 font-medium">Criterion</th>
                  <th className="py-1.5 text-right font-mono font-medium">
                    Earlier
                  </th>
                  <th className="py-1.5 text-right font-mono font-medium">
                    Now
                  </th>
                  <th className="py-1.5 text-right font-mono font-medium">
                    Delta
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1EB]">
                {event.criterionDiffs.map((d) => (
                  <tr key={d.criterionId}>
                    <td className="py-1.5 text-[#1A1917]">{d.criterionName}</td>
                    <td className="py-1.5 text-right font-mono text-[#64605A]">
                      {d.earlierScore}/{d.maxPoints}
                    </td>
                    <td className="py-1.5 text-right font-mono text-[#1A1917]">
                      {d.anchorScore}/{d.maxPoints}
                    </td>
                    <td
                      className={`py-1.5 text-right font-mono font-semibold ${
                        d.delta === 0 ? "text-[#64605A]" : "text-[#B84A27]"
                      }`}
                    >
                      {d.delta > 0 ? `+${d.delta}` : d.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>

        {/* Confirm True Score */}
        <div className="mt-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64605A]">
            Confirm True Score for This Paper
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setResolution("keep_earlier")}
              className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                resolution === "keep_earlier"
                  ? "border-[#1A1917] bg-white font-semibold text-[#1A1917]"
                  : "border-[#E6E1D8] bg-white/60 text-[#64605A]"
              }`}
            >
              Keep Earlier ({event.earlierScore})
            </button>
            <button
              type="button"
              onClick={() => setResolution("keep_newer")}
              className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                resolution === "keep_newer"
                  ? "border-[#1A1917] bg-white font-semibold text-[#1A1917]"
                  : "border-[#E6E1D8] bg-white/60 text-[#64605A]"
              }`}
            >
              Keep Newer ({event.anchorScore})
            </button>
            <button
              type="button"
              onClick={() => setResolution("reconciled")}
              className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                resolution === "reconciled"
                  ? "border-[#1A1917] bg-white font-semibold text-[#1A1917]"
                  : "border-[#E6E1D8] bg-white/60 text-[#64605A]"
              }`}
            >
              Set Reconciled Score
            </button>
          </div>

          {resolution === "reconciled" && (
            <div className="flex items-center gap-3 rounded-xl border border-[#E6E1D8] bg-white px-4 py-2.5">
              <span className="text-xs text-[#64605A]">Reconciled score:</span>
              <input
                type="range"
                min={0}
                max={maxPts}
                value={customScore}
                onChange={(e) => setCustomScore(Number(e.target.value))}
                className="dg-slider flex-1"
              />
              <span className="font-mono text-sm font-semibold text-[#1A1917]">
                {customScore}/{maxPts}
              </span>
            </div>
          )}

          {/* Flag drift window papers */}
          {event.flaggedWindowSlots.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E6E1D8] bg-white px-3.5 py-2.5 text-xs text-[#1A1917]">
              <input
                type="checkbox"
                checked={flagWindow}
                onChange={(e) => setFlagWindow(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1A1917]"
              />
              <span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Flag className="h-3 w-3 text-[#B84A27]" />
                  Flag the last {event.flaggedWindowSlots.length} paper
                  {event.flaggedWindowSlots.length > 1 ? "s" : ""} in this drift
                  window for 1-click re-check
                </span>{" "}
                <span className="text-[#64605A]">
                  (Papers{" "}
                  {event.flaggedWindowSlots.map((s) => `#${s + 1}`).join(", ")})
                </span>
              </span>
            </label>
          )}
        </div>

        {/* Unlock Footer */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E1D8] pt-4">
          {secondsLeft > 0 && !bypassReady ? (
            <button
              type="button"
              onClick={() => setBypassReady(true)}
              className="text-xs text-[#64605A] underline decoration-[#C9C2B6] underline-offset-4 hover:text-[#1A1917]"
            >
              I&apos;ve reviewed both scores — ready to unlock
            </button>
          ) : (
            <span className="text-xs text-[#2D5A47]">
              Standards recalibrated. Ready to resume blind queue.
            </span>
          )}

          <button
            type="button"
            disabled={!canUnlock || submitting}
            onClick={() => void handleUnlock()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1A1917] px-5 py-2.5 text-sm font-medium text-[#FAF8F5] transition hover:bg-[#2E2C29] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {canUnlock ? (
              <Unlock className="h-4 w-4" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            <span>
              {submitting ? "Unlocking…" : "Recalibrated — Unlock Queue"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
