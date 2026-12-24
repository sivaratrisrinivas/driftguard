# DriftGuard

## Description

DriftGuard is a web application that checks human essay graders for sequential grading drift and alphabetical order bias while they grade. It does not score essays with AI. Every score comes from the human grader.

The live application runs at [driftguard-zeta.vercel.app](https://driftguard-zeta.vercel.app).

## Motivation

Teachers grading 25 or more essays in one sitting lose consistency over time. Fatigue pulls later scores up or down compared to earlier papers, and grading in alphabetical order rewards or penalizes students near the end of the roster. Most graders notice the shift only after grades go out, if they notice at all.

DriftGuard strips student names and randomizes the grading order before grading begins. It then inserts a paper you already graded later in the stack with different typography and margins. When you score that repeat paper 10 percentage points or more away from your earlier agreed score, DriftGuard locks the queue so you can compare both grades and reset before grading the rest of the stack.

## Quick start

Run DriftGuard on your machine with Node.js and npm:

```bash
cp .env.example .env.local
npm install
npm test
npm run dev
```

Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `.env.local` if you want cloud session sync with Supabase Postgres. Without those variables, DriftGuard saves sessions in browser `localStorage`.

You can also try the hosted version at [driftguard-zeta.vercel.app](https://driftguard-zeta.vercel.app) with the pre-loaded 25-essay demo stack.

## Usage

1. Load papers on the setup screen. Choose the 25-essay blind demo stack, or upload a Canvas bulk-download `.zip` archive or individual `.pdf`, `.docx`, or `.txt` files.
2. Review skipped files and unconfirmed names before starting. DriftGuard removes student names, student IDs, and emails from headers and body text. Any file that has zero words left after cleaning appears in the skipped list. When DriftGuard cannot confirm a student name from the text, type the name inline so redaction runs again before grading begins.
3. Build a rubric with 3 to 5 criteria and pick a mode. Fast-Track mode inserts a repeat paper at paper 5. Full Classroom mode inserts repeat papers at papers 15 and 27.
4. Grade the randomized queue. The active rubric criterion and its high, middle, and low score anchors stay pinned above each slider.
5. Resolve any drift alert. If a repeat paper differs from your earlier agreed score by 10 percentage points or more, DriftGuard locks the queue for a 60-second recalibration pause. The modal displays both scores, criterion differences when a matching breakdown exists, and any letter-grade change for reference. Choose whether to keep the earlier score, keep the newer score, or enter a reconciled score. You can also flag papers graded during the drift window.
6. Export grades and review the session report. DriftGuard maps blind IDs back to real student names and Canvas IDs, drops repeat papers from the export, and writes criterion scores that sum to the agreed final score. The session report plots score trajectory, sequential drift slope, self-consistency difference, and alphabetical versus blind Spearman rank correlation.

### Drift alarm calibration

The Vitest suite runs 20,000 seeded full sessions with true paper quality drawn uniformly from 65 to 95, normal grader noise with a standard deviation of 3, a repeat paper chosen from papers 1 through 5, repeats at papers 15 and 27, steady linear drift, and a 10 percentage point threshold:

| Scenario by paper 15 | Caught at paper 15 | Caught across full session |
| --- | ---: | ---: |
| No drift, false alarm | 2.53% | 4.75% |
| 5 points of drift | 11.07% | 43.97% |
| 8 points of drift | 26.95% | 84.49% |
| 12 points of drift | 57.00% | 99.35% |

Grader noise with a standard deviation of 3 hides small shifts at the first repeat, so the alarm catches 5 points of drift 11.07% of the time at paper 15. Keeping the threshold at 10 percentage points trades early detection of mild drift for keeping false alarms below 5% when a grader is steady.

### Architecture and storage

The frontend uses Next.js 16.5.3 with the App Router, TypeScript, and Tailwind CSS. Cloud persistence uses Supabase Postgres tables `driftguard_sessions`, `driftguard_submissions`, `driftguard_grades`, and `driftguard_drift_events` with custom-header Row-Level Security through `x-driftguard-token` and `x-driftguard-owner`. Read `BUILD_LOG.md` for the chronological log of design decisions, bug fixes, and measurements.

## Contributing

Open an issue for bugs or submit a pull request for fixes.

1. Fork the repository and create a branch from `main`.
2. Write a failing test before fixing a bug, then make the test pass.
3. Run the verification suite before opening a pull request:

```bash
npm test
npm run typecheck
npm run build
```

Keep each pull request focused on one issue. Do not add paid external services or AI scoring to the grading loop.
