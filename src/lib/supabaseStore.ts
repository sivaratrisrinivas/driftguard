import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  DriftEventRecord,
  DriftGuardSession,
  GradeRecord,
  SessionSummary,
  SubmissionRecord,
} from "./types";

const LOCAL_OWNER_KEY = "driftguard_owner_token_v1";
const LOCAL_SESSIONS_KEY = "driftguard_local_sessions_v1";

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function getOrCreateOwnerToken(): string {
  if (typeof window === "undefined") return "ow_ssr_placeholder_token";
  let existing = window.localStorage.getItem(LOCAL_OWNER_KEY);
  if (!existing || existing.length < 16) {
    existing = "ow_" + crypto.randomUUID().replace(/-/g, "");
    window.localStorage.setItem(LOCAL_OWNER_KEY, existing);
  }
  return existing;
}

export function generateSessionToken(): string {
  return "dg_" + crypto.randomUUID().replace(/-/g, "");
}

const clientCache = new Map<string, SupabaseClient>();

function makeClient(headers: Record<string, string>): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const cacheKey = `${headers["x-driftguard-token"] ?? ""}|${headers["x-driftguard-owner"] ?? ""}`;
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;
  const client = createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `dg-sb-${cacheKey.slice(0, 24)}`,
    },
    global: { headers },
  });
  clientCache.set(cacheKey, client);
  return client;
}

// LocalStorage fallback helpers
function readLocalSessions(): Record<string, DriftGuardSession> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DriftGuardSession>) : {};
  } catch {
    return {};
  }
}

export function saveLocalSession(session: DriftGuardSession): void {
  if (typeof window === "undefined") return;
  try {
    const all = readLocalSessions();
    all[session.sessionToken] = session;
    window.localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalSession(token: string): DriftGuardSession | null {
  const all = readLocalSessions();
  return all[token] ?? null;
}

export async function createCloudSession(
  session: DriftGuardSession
): Promise<{ session: DriftGuardSession; synced: boolean; error?: string }> {
  saveLocalSession(session);
  const client = makeClient({
    "x-driftguard-token": session.sessionToken,
    "x-driftguard-owner": session.ownerToken,
  });
  if (!client) {
    return { session, synced: false, error: "Supabase env not configured" };
  }

  try {
    const { data: sessionRow, error: sErr } = await client
      .from("driftguard_sessions")
      .insert({
        session_token: session.sessionToken,
        owner_token: session.ownerToken,
        title: session.title,
        mode: session.mode,
        rubric: session.rubric,
        queue_order: session.queueOrder,
        current_index: session.currentIndex,
        is_locked: session.isLocked,
        pending_drift_event_id: session.pendingDriftEventId,
        flagged_slot_indices: session.flaggedSlotIndices,
        elapsed_seconds: session.elapsedSeconds,
        completed_at: session.completedAt,
      })
      .select("id")
      .single();

    if (sErr || !sessionRow) {
      return { session, synced: false, error: sErr?.message ?? "Insert failed" };
    }

    const sessionId = sessionRow.id as string;
    const subRows = session.submissions.map((s) => ({
      session_id: sessionId,
      external_key: s.externalKey,
      original_filename: s.originalFilename,
      student_name: s.studentName,
      student_id: s.studentId,
      alphabetical_rank: s.alphabeticalRank,
      cleaned_text: s.cleanedText,
      stripped_headers: s.strippedHeaders,
      word_count: s.wordCount,
    }));

    const { data: insertedSubs, error: subErr } = await client
      .from("driftguard_submissions")
      .insert(subRows)
      .select("id, external_key");

    if (subErr || !insertedSubs) {
      return {
        session: { ...session, id: sessionId },
        synced: false,
        error: subErr?.message ?? "Submissions insert failed",
      };
    }

    const idByKey = new Map<string, string>(
      insertedSubs.map((r) => [r.external_key as string, r.id as string])
    );

    const hydrated: DriftGuardSession = {
      ...session,
      id: sessionId,
      submissions: session.submissions.map((s) => ({
        ...s,
        id: idByKey.get(s.externalKey),
      })),
    };
    saveLocalSession(hydrated);
    return { session: hydrated, synced: true };
  } catch (err) {
    return {
      session,
      synced: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function syncSessionProgress(
  session: DriftGuardSession,
  latestGrade?: GradeRecord,
  latestDriftEvent?: DriftEventRecord | null
): Promise<{ synced: boolean; error?: string }> {
  saveLocalSession(session);
  if (!session.id) return { synced: false, error: "No cloud session id" };

  const client = makeClient({
    "x-driftguard-token": session.sessionToken,
    "x-driftguard-owner": session.ownerToken,
  });
  if (!client) return { synced: false };

  try {
    const subIdMap = new Map(
      session.submissions.map((s) => [s.externalKey, s.id])
    );

    if (latestGrade) {
      const subId = subIdMap.get(latestGrade.submissionKey);
      if (subId) {
        const { error: gErr } = await client.from("driftguard_grades").upsert(
          {
            session_id: session.id,
            slot_index: latestGrade.slotIndex,
            submission_id: subId,
            is_silent_anchor: latestGrade.isSilentAnchor,
            criterion_scores: latestGrade.criterionScores,
            total_score: latestGrade.totalScore,
            letter_grade: latestGrade.letterGrade,
            comment: latestGrade.comment,
            reconciled_score: latestGrade.reconciledScore,
            recheck_completed: latestGrade.recheckCompleted,
            graded_at: latestGrade.gradedAt,
          },
          { onConflict: "session_id,slot_index" }
        );
        if (gErr) return { synced: false, error: gErr.message };
      }
    }

    if (latestDriftEvent) {
      const subId = subIdMap.get(latestDriftEvent.submissionKey);
      if (subId) {
        const { error: dErr } = await client
          .from("driftguard_drift_events")
          .upsert(
            {
              id: latestDriftEvent.id,
              session_id: session.id,
              submission_id: subId,
              earlier_slot_index: latestDriftEvent.earlierSlotIndex,
              anchor_slot_index: latestDriftEvent.anchorSlotIndex,
              earlier_score: latestDriftEvent.earlierScore,
              earlier_letter: latestDriftEvent.earlierLetter,
              anchor_score: latestDriftEvent.anchorScore,
              anchor_letter: latestDriftEvent.anchorLetter,
              score_delta: latestDriftEvent.scoreDelta,
              letter_grade_steps: latestDriftEvent.letterGradeSteps,
              criterion_diffs: latestDriftEvent.criterionDiffs,
              resolution: latestDriftEvent.resolution,
              reconciled_score: latestDriftEvent.reconciledScore,
              flagged_window_slots: latestDriftEvent.flaggedWindowSlots,
              triggered_at: latestDriftEvent.triggeredAt,
              resolved_at: latestDriftEvent.resolvedAt,
            },
            { onConflict: "id" }
          );
        if (dErr) return { synced: false, error: dErr.message };
      }
    }

    const { error: sErr } = await client
      .from("driftguard_sessions")
      .update({
        current_index: session.currentIndex,
        is_locked: session.isLocked,
        pending_drift_event_id: session.pendingDriftEventId,
        flagged_slot_indices: session.flaggedSlotIndices,
        elapsed_seconds: session.elapsedSeconds,
        completed_at: session.completedAt,
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.id);

    if (sErr) return { synced: false, error: sErr.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}

export async function loadCloudSessionByToken(
  sessionToken: string
): Promise<{ session: DriftGuardSession | null; source: "cloud" | "local" }> {
  const client = makeClient({
    "x-driftguard-token": sessionToken,
    "x-driftguard-owner": getOrCreateOwnerToken(),
  });

  if (client) {
    try {
      const { data: sRow, error: sErr } = await client
        .from("driftguard_sessions")
        .select("*")
        .eq("session_token", sessionToken)
        .maybeSingle();

      if (!sErr && sRow) {
        const [subsRes, gradesRes, eventsRes] = await Promise.all([
          client
            .from("driftguard_submissions")
            .select("*")
            .eq("session_id", sRow.id)
            .order("alphabetical_rank", { ascending: true }),
          client
            .from("driftguard_grades")
            .select("*")
            .eq("session_id", sRow.id)
            .order("slot_index", { ascending: true }),
          client
            .from("driftguard_drift_events")
            .select("*")
            .eq("session_id", sRow.id)
            .order("triggered_at", { ascending: true }),
        ]);

        const submissions: SubmissionRecord[] = (subsRes.data ?? []).map((r) => ({
          id: r.id as string,
          externalKey: r.external_key as string,
          originalFilename: r.original_filename as string,
          studentName: r.student_name as string,
          studentId: r.student_id as string,
          alphabeticalRank: Number(r.alphabetical_rank),
          cleanedText: r.cleaned_text as string,
          strippedHeaders: (r.stripped_headers as string[]) ?? [],
          wordCount: Number(r.word_count),
        }));

        const keyBySubId = new Map(submissions.map((s) => [s.id!, s.externalKey]));

        const grades: GradeRecord[] = (gradesRes.data ?? []).map((r) => ({
          slotIndex: Number(r.slot_index),
          submissionKey: keyBySubId.get(r.submission_id as string) ?? "",
          isSilentAnchor: Boolean(r.is_silent_anchor),
          criterionScores: (r.criterion_scores as Record<string, number>) ?? {},
          totalScore: Number(r.total_score),
          letterGrade: r.letter_grade as string,
          comment: (r.comment as string) ?? "",
          reconciledScore:
            r.reconciled_score !== null ? Number(r.reconciled_score) : null,
          recheckCompleted: Boolean(r.recheck_completed),
          gradedAt: r.graded_at as string,
        }));

        const driftEvents: DriftEventRecord[] = (eventsRes.data ?? []).map((r) => ({
          id: r.id as string,
          submissionKey: keyBySubId.get(r.submission_id as string) ?? "",
          earlierSlotIndex: Number(r.earlier_slot_index),
          anchorSlotIndex: Number(r.anchor_slot_index),
          earlierScore: Number(r.earlier_score),
          earlierLetter: r.earlier_letter as string,
          anchorScore: Number(r.anchor_score),
          anchorLetter: r.anchor_letter as string,
          scoreDelta: Number(r.score_delta),
          letterGradeSteps: Number(r.letter_grade_steps),
          criterionDiffs: r.criterion_diffs ?? [],
          resolution: r.resolution ?? null,
          reconciledScore:
            r.reconciled_score !== null ? Number(r.reconciled_score) : null,
          flaggedWindowSlots: (r.flagged_window_slots as number[]) ?? [],
          triggeredAt: r.triggered_at as string,
          resolvedAt: (r.resolved_at as string | null) ?? null,
        }));

        const hydrated: DriftGuardSession = {
          id: sRow.id as string,
          sessionToken: sRow.session_token as string,
          ownerToken: sRow.owner_token as string,
          title: sRow.title as string,
          mode: sRow.mode as "fast_track" | "full_stack",
          rubric: sRow.rubric,
          submissions,
          queueOrder: sRow.queue_order,
          grades,
          driftEvents,
          currentIndex: Number(sRow.current_index),
          isLocked: Boolean(sRow.is_locked),
          pendingDriftEventId: (sRow.pending_drift_event_id as string | null) ?? null,
          flaggedSlotIndices: (sRow.flagged_slot_indices as number[]) ?? [],
          elapsedSeconds: Number(sRow.elapsed_seconds ?? 0),
          completedAt: (sRow.completed_at as string | null) ?? null,
          createdAt: sRow.created_at as string,
          updatedAt: sRow.updated_at as string,
        };
        saveLocalSession(hydrated);
        return { session: hydrated, source: "cloud" };
      }
    } catch {
      // Fall through to local
    }
  }

  return { session: loadLocalSession(sessionToken), source: "local" };
}

export async function listOwnerSessions(): Promise<SessionSummary[]> {
  const ownerToken = getOrCreateOwnerToken();
  const summaries = new Map<string, SessionSummary>();

  // Local sessions first
  const locals = readLocalSessions();
  for (const s of Object.values(locals)) {
    summaries.set(s.sessionToken, {
      id: s.id,
      sessionToken: s.sessionToken,
      title: s.title,
      mode: s.mode,
      currentIndex: s.currentIndex,
      totalSlots: s.queueOrder.length,
      isLocked: s.isLocked,
      completedAt: s.completedAt,
      updatedAt: s.updatedAt,
      source: "local",
    });
  }

  // Cloud sessions override local metadata
  const client = makeClient({ "x-driftguard-owner": ownerToken });
  if (client) {
    try {
      const { data, error } = await client
        .from("driftguard_sessions")
        .select(
          "id, session_token, title, mode, current_index, queue_order, is_locked, completed_at, updated_at"
        )
        .eq("owner_token", ownerToken)
        .order("updated_at", { ascending: false })
        .limit(12);

      if (!error && data) {
        for (const r of data) {
          summaries.set(r.session_token as string, {
            id: r.id as string,
            sessionToken: r.session_token as string,
            title: r.title as string,
            mode: r.mode as "fast_track" | "full_stack",
            currentIndex: Number(r.current_index),
            totalSlots: Array.isArray(r.queue_order) ? r.queue_order.length : 0,
            isLocked: Boolean(r.is_locked),
            completedAt: (r.completed_at as string | null) ?? null,
            updatedAt: r.updated_at as string,
            source: "cloud",
          });
        }
      }
    } catch {
      // Keep local summaries
    }
  }

  return Array.from(summaries.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}
