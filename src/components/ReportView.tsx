"use client";

import { useState, useMemo } from "react";
import {
  Download,
  ArrowLeft,
  CheckCircle2,
  Flag,
  RotateCcw,
  Share2,
  Check,
  TrendingDown,
  ShieldCheck,
} from "lucide-react";
import type { DriftGuardSession } from "@/lib/types";
import {
  computeSessionReport,
  exportCanvasCsv,
  rubricMaxPoints,
  scoreToLetterGrade,
  scoreToPercent,
} from "@/lib/harness";

interface ReportViewProps {
  session: DriftGuardSession;
  onBackToGrading: () => void;
  onNewSession: () => void;
  onUpdateFlaggedScore: (slotIndex: number, newScore: number) => Promise<void>;
}

export default function ReportView({
  session,
  onBackToGrading,
  onNewSession,
  onUpdateFlaggedScore,
}: ReportViewProps) {
  const report = useMemo(() => computeSessionReport(session), [session]);
  const maxPts = rubricMaxPoints(session.rubric);
  const [copiedLink, setCopiedLink] = useState(false);
  const [recheckSlot, setRecheckSlot] = useState<number | null>(null);
  const [recheckScore, setRecheckScore] = useState<number>(80);
  const [savingRecheck, setSavingRecheck] = useState(false);

  const subMap = useMemo(
    () => new Map(session.submissions.map((s) => [s.externalKey, s])),
    [session.submissions]
  );

  // Build CSV preview rows
  const canonicalRows = useMemo(() => {
    const gradeMap = new Map(
      session.grades
        .filter((g) => !g.isSilentAnchor)
        .map((g) => [g.submissionKey, g])
    );
    return [...session.submissions]
      .sort((a, b) => a.studentName.localeCompare(b.studentName))
      .map((s) => {
        const g = gradeMap.get(s.externalKey);
        const finalScore = g ? (g.reconciledScore ?? g.totalScore) : null;
        return {
          studentName: s.studentName,
          studentId: s.studentId,
          finalScore,
          letterGrade:
            finalScore !== null
              ? scoreToLetterGrade(scoreToPercent(finalScore, maxPts))
              : "—",
          reconciled: Boolean(g && g.reconciledScore !== null),
          comment: g?.comment ?? "",
        };
      });
  }, [session.submissions, session.grades, maxPts]);

  function handleExportCsv() {
    const csv = exportCanvasCsv(
      session.submissions,
      session.grades,
      session.rubric
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `driftguard-canvas-${session.sessionToken.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function copyShareLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/?session=${encodeURIComponent(session.sessionToken)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  // SVG Chart Geometry
  const svgW = 720;
  const svgH = 230;
  const padL = 42;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const series = report.scoreSeries;
  const xFor = (idx: number) =>
    series.length <= 1
      ? padL + plotW / 2
      : padL + (idx / (series.length - 1)) * plotW;
  const yFor = (score: number) =>
    padT + plotH - (Math.max(0, Math.min(maxPts, score)) / maxPts) * plotH;

  const linePath =
    series.length > 0
      ? series
          .map(
            (pt, i) =>
              `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(1)} ${yFor(pt.score).toFixed(1)}`
          )
          .join(" ")
      : "";

  // Linear trendline endpoints
  let trendStartY = yFor(report.meanScore);
  let trendEndY = yFor(report.meanScore);
  if (series.length >= 2) {
    const slopePerPaper = report.driftSlopePer10Papers / 10;
    const meanIdx = (series.length - 1) / 2;
    const startVal = report.meanScore + slopePerPaper * (0 - meanIdx);
    const endVal =
      report.meanScore + slopePerPaper * (series.length - 1 - meanIdx);
    trendStartY = yFor(startVal);
    trendEndY = yFor(endVal);
  }

  const activeRecheckSub =
    recheckSlot !== null
      ? (() => {
          const slot = session.queueOrder.find((s) => s.slotIndex === recheckSlot);
          return slot ? subMap.get(slot.submissionKey) : undefined;
        })()
      : undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Top Actions */}
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E1D8] pb-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-[#64605A]">
            Session Drift Report · {session.title}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-[#1A1917] sm:text-4xl">
            Fairness &amp; Calibration Audit
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.currentIndex < session.queueOrder.length && (
            <button
              type="button"
              onClick={onBackToGrading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E1D8] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1917] hover:border-[#1A1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Resume Queue
            </button>
          )}
          <button
            type="button"
            onClick={copyShareLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E1D8] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1917] hover:border-[#1A1917]"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#2D5A47]" /> Copied Link
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 text-[#64605A]" /> Share Session
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1A1917] px-4 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#2E2C29]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Canvas-Ready CSV
          </button>
        </div>
      </header>

      {/* 4 Crisp Metric Tiles */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-[#E6E1D8] bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#64605A]">
            Unique Papers Graded
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#1A1917]">
            {report.gradedUniquePapers}
            <span className="text-sm font-normal text-[#64605A]">
              /{report.totalUniquePapers}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#64605A]">
            Mean {report.meanScore} / {maxPts}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E6E1D8] bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#64605A]">
            Self-Consistency Delta
          </p>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold ${
              report.meanSelfConsistencyDelta !== null &&
              report.meanSelfConsistencyDelta >= 10
                ? "text-[#B84A27]"
                : "text-[#2D5A47]"
            }`}
          >
            {report.meanSelfConsistencyDelta !== null
              ? `±${report.meanSelfConsistencyDelta} pts`
              : "Pending"}
          </p>
          <p className="mt-1 text-xs text-[#64605A]">
            {report.anchorChecksRun} silent anchor
            {report.anchorChecksRun === 1 ? "" : "s"} ·{" "}
            {report.driftGatesTriggered} gate
            {report.driftGatesTriggered === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E6E1D8] bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#64605A]">
            Sequential Drift Slope
          </p>
          <p className="mt-1.5 flex items-center gap-1 font-mono text-2xl font-semibold text-[#1A1917]">
            {report.driftSlopePer10Papers > 0 ? "+" : ""}
            {report.driftSlopePer10Papers}
            <span className="text-xs font-normal text-[#64605A]">/10</span>
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-[#64605A]">
            <TrendingDown className="h-3 w-3" />
            pts per 10 papers
          </p>
        </div>

        <div className="rounded-2xl border border-[#E6E1D8] bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#64605A]">
            Alphabetical Bias Audit
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#2D5A47]">
            ρ = {report.alphabeticalSpearmanRho.toFixed(2)}
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-[#64605A]">
            <ShieldCheck className="h-3 w-3 text-[#2D5A47]" />
            Blind randomized order
          </p>
        </div>
      </section>

      {/* SVG Score-Over-Time Chart */}
      <section className="mt-6 rounded-2xl border border-[#E6E1D8] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1A1917]">
              Score Trajectory Across Grading Session
            </h2>
            <p className="text-xs text-[#64605A]">
              Tracks sequential fatigue drift across blind queue slots and marks
              where the Backpressure Gate fired.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64605A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#1A1917]" /> Paper
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#B84A27]" /> Drift
              Gate Fired
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-[#2D5A47]" /> Drift Trendline
            </span>
          </div>
        </div>

        {series.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#64605A]">
            Grade at least one paper to plot score trajectory.
          </p>
        ) : (
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="h-auto w-full"
              role="img"
              aria-label="Score trajectory over grading session"
            >
              {/* Horizontal grid lines */}
              {[0, 25, 50, 75, 100].map((pct) => {
                const val = Math.round((pct / 100) * maxPts);
                const y = yFor(val);
                return (
                  <g key={pct}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#EFECE6"
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#64605A"
                      fontFamily="var(--font-mono)"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* OLS Drift Trendline */}
              {series.length >= 2 && (
                <line
                  x1={padL}
                  y1={trendStartY}
                  x2={svgW - padR}
                  y2={trendEndY}
                  stroke="#2D5A47"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                />
              )}

              {/* Score polyline */}
              <path
                d={linePath}
                fill="none"
                stroke="#1A1917"
                strokeWidth={2}
                strokeLinejoin="round"
              />

              {/* Points */}
              {series.map((pt, i) => {
                const cx = xFor(i);
                const cy = yFor(pt.score);
                return (
                  <g key={pt.slotIndex}>
                    {pt.triggeredGate && (
                      <line
                        x1={cx}
                        y1={padT}
                        x2={cx}
                        y2={svgH - padB}
                        stroke="#B84A27"
                        strokeWidth={1.25}
                        strokeDasharray="3 3"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={pt.triggeredGate ? 6 : pt.isSilentAnchor ? 5 : 4}
                      fill={
                        pt.triggeredGate
                          ? "#B84A27"
                          : pt.isSilentAnchor
                          ? "#2D5A47"
                          : "#1A1917"
                      }
                      stroke="#FAF8F5"
                      strokeWidth={1.5}
                    />
                    {(series.length <= 12 || i % 3 === 0 || pt.triggeredGate) && (
                      <text
                        x={cx}
                        y={svgH - 12}
                        textAnchor="middle"
                        fontSize="10"
                        fill={pt.triggeredGate ? "#B84A27" : "#64605A"}
                        fontFamily="var(--font-mono)"
                      >
                        #{pt.blindNumber}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* Flagged Drift-Window Re-check Queue */}
      {report.flaggedPapers.length > 0 && (
        <section className="mt-6 rounded-2xl border border-[#B84A27]/30 bg-white p-5 sm:p-6">
          <div className="mb-3 flex items-center gap-2">
            <Flag className="h-4 w-4 text-[#B84A27]" />
            <h2 className="text-sm font-semibold text-[#1A1917]">
              Flagged Drift-Window Papers (1-Click Re-check)
            </h2>
          </div>
          <p className="mb-4 text-xs text-[#64605A]">
            These submissions were scored just before a Backpressure Gate fired.
            Spot-check and adjust any score before exporting to Canvas.
          </p>

          <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#EFECE6]">
            {report.flaggedPapers.map((fp) => (
              <div
                key={fp.slotIndex}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-[#1A1917]">
                    {fp.blindLabel} ·{" "}
                    <span className="font-mono text-xs text-[#64605A]">
                      {fp.studentName} ({fp.studentId})
                    </span>
                  </p>
                  <p className="font-mono text-xs text-[#64605A]">
                    Current score: {fp.currentScore}/{maxPts} ({fp.letterGrade})
                  </p>
                </div>

                {fp.recheckCompleted ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#2D5A47]/10 px-2.5 py-1 text-xs font-medium text-[#2D5A47]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Re-checked
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRecheckSlot(fp.slotIndex);
                      setRecheckScore(fp.currentScore);
                    }}
                    className="rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-[#1A1917] hover:border-[#1A1917]"
                  >
                    Re-check Paper
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Inline 1-Click Re-check Drawer */}
          {recheckSlot !== null && activeRecheckSub && (
            <div className="mt-4 rounded-xl border border-[#1A1917] bg-[#FAF8F5] p-4">
              <p className="font-mono text-xs font-semibold text-[#1A1917]">
                Re-checking Paper #{recheckSlot + 1} · {activeRecheckSub.studentName}
              </p>
              <p className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-[#E6E1D8] bg-white p-3 font-serif text-sm leading-relaxed text-[#1A1917]">
                {activeRecheckSub.cleanedText}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-[#64605A]">
                  Adjusted Score:
                </span>
                <input
                  type="range"
                  min={0}
                  max={maxPts}
                  value={recheckScore}
                  onChange={(e) => setRecheckScore(Number(e.target.value))}
                  className="dg-slider max-w-xs flex-1"
                />
                <span className="font-mono text-sm font-semibold text-[#1A1917]">
                  {recheckScore}/{maxPts}
                </span>
                <button
                  type="button"
                  disabled={savingRecheck}
                  onClick={async () => {
                    setSavingRecheck(true);
                    try {
                      await onUpdateFlaggedScore(recheckSlot, recheckScore);
                      setRecheckSlot(null);
                    } finally {
                      setSavingRecheck(false);
                    }
                  }}
                  className="rounded-lg bg-[#1A1917] px-3.5 py-1.5 text-xs font-medium text-[#FAF8F5]"
                >
                  {savingRecheck ? "Saving…" : "Confirm Re-check"}
                </button>
                <button
                  type="button"
                  onClick={() => setRecheckSlot(null)}
                  className="text-xs text-[#64605A] hover:text-[#1A1917]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Canvas CSV Re-Mapping Preview Table */}
      <section className="mt-6 rounded-2xl border border-[#E6E1D8] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1A1917]">
              Canvas Export Preview (Re-Mapped to Student IDs)
            </h2>
            <p className="text-xs text-[#64605A]">
              Silent anchor duplicates are automatically excluded; reconciled
              scores replace drifted scores.
            </p>
          </div>
          <span className="font-mono text-xs text-[#64605A]">
            {canonicalRows.length} unique students
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EFECE6] text-[#64605A]">
                <th className="py-2 pr-3 font-medium">Student</th>
                <th className="py-2 pr-3 font-mono font-medium">Canvas ID</th>
                <th className="py-2 pr-3 text-right font-mono font-medium">
                  Final Score
                </th>
                <th className="py-2 pr-3 text-center font-mono font-medium">
                  Grade
                </th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4F1EB]">
              {canonicalRows.slice(0, 10).map((row) => (
                <tr key={row.studentId}>
                  <td className="py-2 pr-3 font-medium text-[#1A1917]">
                    {row.studentName}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[#64605A]">
                    {row.studentId}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-[#1A1917]">
                    {row.finalScore !== null ? `${row.finalScore}/${maxPts}` : "—"}
                  </td>
                  <td className="py-2 pr-3 text-center font-mono text-[#1A1917]">
                    {row.letterGrade}
                  </td>
                  <td className="py-2 text-[#64605A]">
                    {row.reconciled ? (
                      <span className="rounded bg-[#2D5A47]/10 px-1.5 py-0.5 text-[11px] font-medium text-[#2D5A47]">
                        Reconciled
                      </span>
                    ) : row.finalScore !== null ? (
                      "Graded"
                    ) : (
                      "Ungraded"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {canonicalRows.length > 10 && (
            <p className="mt-2 text-center text-[11px] text-[#64605A]">
              Showing first 10 of {canonicalRows.length} rows — click “Export
              Canvas-Ready CSV” for the complete gradebook file.
            </p>
          )}
        </div>
      </section>

      <div className="mt-8 text-center">
        <button
          type="button"
          onClick={onNewSession}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64605A] hover:text-[#1A1917]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Start a new grading session
        </button>
      </div>
    </div>
  );
}
