import { NextResponse } from "next/server";

import { hasOpenAiEnv, hasSupabaseEnv } from "@/lib/env";
import { interpretLikedMomentWithModel } from "@/lib/interpretation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getBootstrapPayload,
  getLikedMomentForInterpretation,
  persistInterpretation,
  refreshTasteMemoryProfile,
} from "@/lib/repository";
import type { SourceItem } from "@/lib/types";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseEnv() || !hasOpenAiEnv()) {
    return NextResponse.json(
      { error: "Supabase or OpenAI environment variables are missing." },
      { status: 503 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const record = await getLikedMomentForInterpretation({
    supabase,
    userId: user.id,
    momentId: id,
  });

  const selection = record.moment_selections;
  const sourceRow = record.source_items;
  const source: SourceItem = {
    id: String(sourceRow.id),
    type: sourceRow.type as SourceItem["type"],
    title: String(sourceRow.title),
    artist: String(sourceRow.artist),
    durationMs: Number(sourceRow.duration_ms),
    rightsTier: sourceRow.rights_tier as SourceItem["rightsTier"],
    analysisPolicy: sourceRow.analysis_policy as SourceItem["analysisPolicy"],
    storagePolicy: sourceRow.storage_policy as SourceItem["storagePolicy"],
    playbackRef: String(sourceRow.playback_ref),
    audioStoragePath: (sourceRow.storage_object_path as string | null) ?? null,
  };

  const interpreted = await interpretLikedMomentWithModel({
    source,
    memo: String(record.raw_memo),
    startMs: Number(selection.start_ms),
    endMs: Number(selection.end_ms),
  });

  await persistInterpretation({
    supabase,
    userId: user.id,
    momentId: id,
    aiHypothesisText: interpreted.aiHypothesisText,
    structuredFeatures: interpreted.structuredFeatures,
    embedding: interpreted.embedding,
  });

  await refreshTasteMemoryProfile({
    supabase,
    adminClient: process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseAdminClient()
      : null,
    userId: user.id,
    userEmail: user.email ?? "",
  });

  const payload = await getBootstrapPayload({
    supabase,
    adminClient: process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseAdminClient()
      : null,
    userId: user.id,
    userEmail: user.email ?? "",
  });
  const likedMoment = payload.likedMoments.find((moment) => moment.id === id);

  return NextResponse.json({ likedMoment });
}
