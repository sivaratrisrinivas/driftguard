"use client";

import { useState, useRef } from "react";
import {
  Upload,
  Play,
  Sliders,
  Cloud,
  HardDrive,
  Plus,
  Trash2,
  CheckCircle2,
  FileText,
  ArrowRight,
  Clock,
  ShieldCheck,
} from "lucide-react";
import type {
  RubricCriterion,
  SessionMode,
  SessionSummary,
  SubmissionRecord,
} from "@/lib/types";
import { DEFAULT_RUBRIC } from "@/data/demoStack";
import { ingestUploadedFiles, stripIdentifyingInfo } from "@/lib/ingest";
import { rubricMaxPoints } from "@/lib/harness";

interface SetupViewProps {
  savedSessions: SessionSummary[];
  loadingSessions: boolean;
  onLaunchDemo: (mode: SessionMode, rubric: RubricCriterion[]) => Promise<void>;
  onLaunchCustom: (
    title: string,
    submissions: SubmissionRecord[],
    mode: SessionMode,
    rubric: RubricCriterion[]
  ) => Promise<void>;
  onResumeSession: (token: string) => Promise<void>;
  isStarting: boolean;
}

export default function SetupView({
  savedSessions,
  loadingSessions,
  onLaunchDemo,
  onLaunchCustom,
  onResumeSession,
  isStarting,
}: SetupViewProps) {
  const [sourceTab, setSourceTab] = useState<"demo" | "upload">("demo");
  const [mode, setMode] = useState<SessionMode>("fast_track");
  const [rubric, setRubric] = useState<RubricCriterion[]>(DEFAULT_RUBRIC);
  const [showRubricEditor, setShowRubricEditor] = useState(false);

  // Custom upload state
  const [customTitle, setCustomTitle] = useState("Essay Stack — Blind Grading");
  const [uploadedSubs, setUploadedSubs] = useState<SubmissionRecord[]>([]);
  const [skippedFiles, setSkippedFiles] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalMax = rubricMaxPoints(rubric);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setParsing(true);
    setUploadError(null);
    try {
      const files = Array.from(fileList);
      const { submissions, skipped } = await ingestUploadedFiles(files);
      if (submissions.length < 2) {
        setUploadError(
          "Please upload at least 2 readable submissions (.zip, .pdf, .docx, or .txt) so silent anchor calibration can run."
        );
      }
      setUploadedSubs(submissions);
      setSkippedFiles(skipped);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not parse uploaded files."
      );
    } finally {
      setParsing(false);
    }
  }

  function updateCriterion(
    idx: number,
    patch: Partial<RubricCriterion>
  ) {
    setRubric((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, ...patch } : c))
    );
  }

  function updateAnchor(
    idx: number,
    band: "high" | "mid" | "low",
    value: string
  ) {
    setRubric((prev) =>
      prev.map((c, i) =>
        i === idx ? { ...c, anchors: { ...c.anchors, [band]: value } } : c
      )
    );
  }

  function addCriterion() {
    if (rubric.length >= 5) return;
    setRubric((prev) => [
      ...prev,
      {
        id: `crit_${Date.now()}`,
        name: "New Criterion",
        maxPoints: 20,
        anchors: {
          high: "Strong, specific execution aligned with prompt.",
          mid: "Adequate execution with minor gaps.",
          low: "Missing or unclear execution.",
        },
      },
    ]);
  }

  function removeCriterion(idx: number) {
    if (rubric.length <= 3) return;
    setRubric((prev) => prev.filter((_, i) => i !== idx));
  }

  const totalStrippedHeaders = uploadedSubs.reduce(
    (sum, s) => sum + s.strippedHeaders.length,
    0
  );
  const unconfirmedSubs = uploadedSubs.filter((s) => s.nameConfirmed === false);

  function handleConfirmStudentName(externalKey: string, typedName: string) {
    setUploadedSubs((prev) =>
      prev.map((s) => {
        if (s.externalKey !== externalKey) return s;
        const cleanName = typedName.trim();
        const sourceText = s.rawText ?? s.cleanedText;
        const { cleanedText, strippedHeaders } = stripIdentifyingInfo(
          sourceText,
          { studentName: cleanName || s.studentName, studentId: s.studentId }
        );
        const wordCount = cleanedText.split(/\s+/).filter(Boolean).length;
        return {
          ...s,
          studentName: cleanName || s.studentName,
          cleanedText,
          strippedHeaders,
          wordCount,
          nameConfirmed: cleanName.split(/\s+/).filter(Boolean).length >= 2,
        };
      })
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      {/* Header */}
      <header className="mb-10">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#E6E1D8] bg-white px-3 py-1 text-xs font-medium text-[#64605A]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#2D5A47]" />
          <span>100% human judgment · zero AI grading</span>
        </div>
        <h1 className="font-serif text-4xl font-medium tracking-tight text-[#1A1917] sm:text-5xl">
          DriftGuard
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#64605A] sm:text-lg">
          A blind grading harness that catches sequential fatigue and
          alphabetical bias in real time—using silent anchor papers, pinned
          rubric standards, and a 60-second recalibration gate.
        </p>
      </header>

      {/* Main Setup Card */}
      <section className="rounded-2xl border border-[#E6E1D8] bg-white p-5 shadow-[0_1px_3px_rgba(26,25,23,0.04)] sm:p-8">
        {/* Source Selector */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
          <div
            className="inline-flex rounded-xl bg-[#F4F1EB] p-1"
            role="tablist"
            aria-label="Submission source"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === "demo"}
              onClick={() => setSourceTab("demo")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                sourceTab === "demo"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#64605A] hover:text-[#1A1917]"
              }`}
            >
              25-Essay Demo Stack
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === "upload"}
              onClick={() => setSourceTab("upload")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                sourceTab === "upload"
                  ? "bg-white text-[#1A1917] shadow-xs"
                  : "text-[#64605A] hover:text-[#1A1917]"
              }`}
            >
              Upload Canvas ZIP / Docs
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRubricEditor((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E1D8] px-3 py-1.5 text-xs font-medium text-[#1A1917] hover:bg-[#FAF8F5]"
          >
            <Sliders className="h-3.5 w-3.5 text-[#64605A]" />
            <span>
              Rubric ({rubric.length} criteria · {totalMax} pts)
            </span>
          </button>
        </div>

        {/* Mode Selector */}
        <div className="mb-6">
          <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-[#64605A]">
            Silent Anchor Cadence
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode("fast_track")}
              className={`rounded-xl border p-4 text-left transition ${
                mode === "fast_track"
                  ? "border-[#1A1917] bg-[#FAF8F5]"
                  : "border-[#E6E1D8] bg-white hover:border-[#C9C2B6]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#1A1917]">
                  Fast-Track Mode
                </span>
                <span className="rounded-full bg-[#2D5A47]/10 px-2 py-0.5 text-[11px] font-medium text-[#2D5A47]">
                  Recommended
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#64605A]">
                Silently re-injects an early paper at{" "}
                <span className="font-mono font-medium text-[#1A1917]">
                  Paper #05
                </span>{" "}
                with subtle layout variation so you can experience the drift
                gate in under 2 minutes.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode("full_stack")}
              className={`rounded-xl border p-4 text-left transition ${
                mode === "full_stack"
                  ? "border-[#1A1917] bg-[#FAF8F5]"
                  : "border-[#E6E1D8] bg-white hover:border-[#C9C2B6]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#1A1917]">
                  Full Classroom Stack
                </span>
                <span className="font-mono text-[11px] text-[#64605A]">
                  #15 &amp; #27
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#64605A]">
                Picks 1 anchor from the first 5 graded papers and silently
                re-injects it around{" "}
                <span className="font-mono font-medium text-[#1A1917]">
                  #15
                </span>{" "}
                and{" "}
                <span className="font-mono font-medium text-[#1A1917]">
                  #27–28
                </span>{" "}
                for real long grading sessions.
              </p>
            </button>
          </div>
        </div>

        {/* Collapsible Rubric Builder */}
        {showRubricEditor && (
          <div className="mb-6 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1A1917]">
                  Rubric &amp; Live Goal Recitation Anchors (3–5 criteria)
                </h2>
                <p className="text-xs text-[#64605A]">
                  These band excerpts stay pinned directly above each score
                  slider during grading.
                </p>
              </div>
              <button
                type="button"
                disabled={rubric.length >= 5}
                onClick={addCriterion}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D8D1C5] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1917] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add Criterion
              </button>
            </div>
            <div className="space-y-3">
              {rubric.map((c, idx) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-[#E6E1D8] bg-white p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) =>
                        updateCriterion(idx, { name: e.target.value })
                      }
                      className="min-w-0 flex-1 rounded-md border border-[#E6E1D8] px-2.5 py-1 text-sm font-medium text-[#1A1917]"
                      aria-label={`Criterion ${idx + 1} name`}
                    />
                    <label className="flex items-center gap-1.5 text-xs text-[#64605A]">
                      Max
                      <input
                        type="number"
                        min={5}
                        max={100}
                        value={c.maxPoints}
                        onChange={(e) =>
                          updateCriterion(idx, {
                            maxPoints: Math.max(5, Number(e.target.value) || 10),
                          })
                        }
                        className="w-16 rounded-md border border-[#E6E1D8] px-2 py-1 font-mono text-xs text-[#1A1917]"
                      />
                      pts
                    </label>
                    <button
                      type="button"
                      disabled={rubric.length <= 3}
                      onClick={() => removeCriterion(idx)}
                      className="rounded-md p-1.5 text-[#64605A] hover:bg-[#FAF8F5] hover:text-[#B84A27] disabled:opacity-30"
                      aria-label="Remove criterion"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(["high", "mid", "low"] as const).map((band) => (
                      <div key={band}>
                        <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wider text-[#64605A]">
                          {band} band
                        </span>
                        <input
                          type="text"
                          value={c.anchors[band]}
                          onChange={(e) =>
                            updateAnchor(idx, band, e.target.value)
                          }
                          className="w-full rounded-md border border-[#EFECE6] bg-[#FAF8F5] px-2 py-1 text-xs text-[#1A1917]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Source Content */}
        {sourceTab === "demo" ? (
          <div className="rounded-xl border border-[#EFECE6] bg-[#FAF8F5] p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-mono text-xs text-[#64605A]">
                  PRE-LOADED BLIND STACK · URBAN POLICY 210
                </p>
                <h2 className="mt-1 font-serif text-xl font-medium text-[#1A1917]">
                  “Should cities ban private cars from historic downtown cores?”
                </h2>
                <p className="mt-1.5 text-sm text-[#64605A]">
                  25 distinct student essays (A–Z roster shuffled blind, all
                  Canvas names &amp; student IDs stripped, ready for Canvas CSV
                  re-mapping on export).
                </p>
              </div>
              <button
                type="button"
                disabled={isStarting}
                onClick={() => onLaunchDemo(mode, rubric)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1A1917] px-5 py-3 text-sm font-medium text-[#FAF8F5] transition hover:bg-[#2E2C29] disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{isStarting ? "Starting…" : "Start Blind Grading"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64605A]">
                Session Title
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-2 text-sm text-[#1A1917]"
              />
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFiles(e.dataTransfer.files);
              }}
              className="cursor-pointer rounded-xl border border-dashed border-[#C9C2B6] bg-[#FAF8F5] p-6 text-center transition hover:border-[#1A1917]"
            >
              <Upload className="mx-auto h-6 w-6 text-[#64605A]" />
              <p className="mt-2 text-sm font-medium text-[#1A1917]">
                {parsing
                  ? "Parsing submissions & stripping student headers…"
                  : "Drop a Canvas bulk-download .ZIP or .PDF / .DOCX / .TXT files"}
              </p>
              <p className="mt-1 text-xs text-[#64605A]">
                Handles{" "}
                <span className="font-mono">
                  lastname_12345_67890_essay.pdf
                </span>{" "}
                naming, strips header names/IDs, and keeps the mapping private
                for CSV export.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".zip,.pdf,.docx,.txt,.md"
                onChange={(e) => void handleFiles(e.target.files)}
                className="hidden"
              />
            </div>

            {uploadError && (
              <p className="rounded-lg bg-[#B84A27]/10 px-3 py-2 text-xs font-medium text-[#B84A27]">
                {uploadError}
              </p>
            )}

            {skippedFiles.length > 0 && (
              <div className="rounded-lg border border-[#B84A27]/25 bg-[#B84A27]/5 px-3 py-2 text-xs text-[#B84A27]">
                <p className="font-medium">
                  Skipped files ({skippedFiles.length}):
                </p>
                <p className="mt-1 font-mono text-[11px] break-all">
                  {skippedFiles.join(", ")}
                </p>
              </div>
            )}

            {unconfirmedSubs.length > 0 && (
              <div className="rounded-xl border border-[#B84A27]/30 bg-[#B84A27]/5 p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#B84A27]">
                  Name not confirmed ({unconfirmedSubs.length}) — type the real
                  student name to re-run redaction before starting:
                </p>
                {unconfirmedSubs.map((sub) => (
                  <div
                    key={sub.externalKey}
                    className="flex flex-wrap items-center gap-2 text-xs"
                  >
                    <span className="font-mono text-[#64605A]">
                      {sub.originalFilename}
                    </span>
                    <input
                      type="text"
                      defaultValue={sub.studentName}
                      placeholder="First Last"
                      onBlur={(e) =>
                        handleConfirmStudentName(sub.externalKey, e.target.value)
                      }
                      className="min-w-[180px] flex-1 rounded-md border border-[#E6E1D8] bg-white px-2.5 py-1 text-xs text-[#1A1917]"
                      aria-label={`Confirm student name for ${sub.originalFilename}`}
                    />
                  </div>
                ))}
              </div>
            )}

            {uploadedSubs.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2D5A47]/25 bg-[#2D5A47]/5 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm text-[#1A1917]">
                  <CheckCircle2 className="h-4 w-4 text-[#2D5A47]" />
                  <span>
                    <strong>{uploadedSubs.length}</strong> submissions parsed ·{" "}
                    <strong>{totalStrippedHeaders}</strong> identifying header
                    lines stripped
                    {skippedFiles.length > 0
                      ? ` (${skippedFiles.length} skipped)`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isStarting || uploadedSubs.length < 2}
                  onClick={() =>
                    onLaunchCustom(customTitle, uploadedSubs, mode, rubric)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1A1917] px-4 py-2 text-sm font-medium text-[#FAF8F5] hover:bg-[#2E2C29] disabled:opacity-50"
                >
                  <span>
                    {isStarting ? "Starting…" : "Launch Blind Queue"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Saved Cloud Sessions */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64605A]">
            Saved Sessions (Supabase Postgres)
          </h2>
          {loadingSessions && (
            <span className="text-xs text-[#64605A]">Checking cloud…</span>
          )}
        </div>

        {savedSessions.length === 0 ? (
          <div className="rounded-xl border border-[#E6E1D8] bg-white/60 px-5 py-4 text-sm text-[#64605A]">
            No saved sessions in this browser yet. Start a blind grading session
            above to persist progress automatically to Supabase Postgres with a
            shareable resume link.
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E6E1D8] bg-white">
            {savedSessions.slice(0, 6).map((s) => (
              <div
                key={s.sessionToken}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[#64605A]" />
                    <span className="truncate text-sm font-medium text-[#1A1917]">
                      {s.title}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F1EB] px-2 py-0.5 text-[11px] text-[#64605A]">
                      {s.source === "cloud" ? (
                        <>
                          <Cloud className="h-3 w-3 text-[#2D5A47]" /> Postgres
                        </>
                      ) : (
                        <>
                          <HardDrive className="h-3 w-3" /> Local
                        </>
                      )}
                    </span>
                    {s.isLocked && (
                      <span className="rounded-full bg-[#B84A27]/10 px-2 py-0.5 text-[11px] font-medium text-[#B84A27]">
                        Gate Paused
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 font-mono text-xs text-[#64605A]">
                    <span>
                      {s.currentIndex}/{s.totalSlots} graded
                    </span>
                    <span>·</span>
                    <span>
                      {s.mode === "fast_track" ? "Fast-Track" : "Full Stack"}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(s.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onResumeSession(s.sessionToken)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E1D8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-[#1A1917] hover:border-[#1A1917]"
                >
                  <span>Resume</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
