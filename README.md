# DriftGuard

A calm, human-in-the-loop grading drift harness that wraps around a human grader to catch **sequential grading fatigue** and **alphabetical bias** in real time.

**100% human judgment. Zero AI grading.**

## How It Works

1. **Blind Ingest & Randomization**
   - Launch the pre-loaded **25-essay realistic blind stack** (Fast-Track mode re-injects an anchor at Paper #5; Full Classroom mode re-injects around #15 and #27) or upload a real Canvas bulk-download `.zip` or `.pdf` / `.docx` / `.txt` files.
   - Parses Canvas filenames (`lastname_studentId_submissionId_essay.pdf`), strips student names/IDs/emails from headers and body text, and Fisher-Yates randomizes the queue to eliminate alphabetical order bias.
2. **Silent Anchor Injection**
   - Invisibly re-inserts a previously graded paper later in the stack with **non-semantic layout variation** (font pairing, measure, line-height, and margins) and a fresh neutral blind number.
3. **Live Goal Recitation**
   - Pins the active rubric criterion and score-band anchor excerpt (High / Mid / Low) directly above each score slider, keeping the grading standard at the active edge of working memory.
4. **Drift Detector & 60-Second Backpressure Gate**
   - If a re-injected anchor paper diverges by **>= 10 percentage points** (`DRIFT_THRESHOLD_PERCENT = 10`) from the grader's earlier agreed score, the queue immediately locks, shows a side-by-side comparison with criterion-by-criterion diffs (plus any letter-grade change as information only), and runs a 60-second recalibration gate before unlocking (with 1-click drift-window flagging).
5. **Canvas-Ready CSV Export & Session Drift Report**
   - Re-maps blind IDs back to real student names and Canvas IDs, excludes silent-anchor duplicates, applies reconciled scores, and plots score trajectory, sequential drift slope, self-consistency delta, and alphabetical-vs-blind Spearman `ρ`.

## Stack & Storage

- **Frontend:** Next.js 16.5.3 (App Router), TypeScript, Tailwind CSS
- **Persistence:** Free-tier Supabase Postgres (`driftguard_sessions`, `driftguard_submissions`, `driftguard_grades`, `driftguard_drift_events`) with custom-header Row-Level Security (`x-driftguard-token` / `x-driftguard-owner`) and automatic browser `localStorage` fallback.
- **Verification:** Vitest suite including 150 seeded end-to-end sessions and a 20,000-session seeded Monte Carlo simulation (`npm test`).

### Drift Alarm Calibration (20,000 Seeded Full Sessions)

Assumptions: true paper quality `Uniform(65, 95)`, normal grader noise `SD = 3`, anchor chosen from papers `#1–#5`, repeats at `#15` and `#27`, steady linear drift, threshold `>= 10` percentage points:

| Scenario (drift by #15) | Caught at first repeat (#15) | Caught across full session (#15 or #27) |
| --- | ---: | ---: |
| No drift (false alarm) | 2.53% | 4.75% |
| 5 pt drift | 11.07% | 43.97% |
| 8 pt drift | 26.95% | 84.49% |
| 12 pt drift | 57.00% | 99.35% |

Mild drift (5 pts by #15) is frequently missed at the first repeat because normal grading noise (`SD = 3`) masks small shifts; keeping the threshold at 10 percentage points trades early sensitivity on small drift for keeping false alarms below 5% on steady graders.

## Running Locally

```bash
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm test
npm run dev
```

See `BUILD_LOG.md` for the full chronological engineering log of decisions, observations, and verification results.
