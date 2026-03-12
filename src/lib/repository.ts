import type { SupabaseClient } from "@supabase/supabase-js";

import { EMPTY_TASTE_MEMORY, buildGenerationContext } from "@/lib/schemas";
import type {
  BootstrapPayload,
  GenerationSession,
  LikedMoment,
  MomentSelection,
  SafetyReview,
  SourceItem,
  StructuredFeatures,
  TasteMemory,
  UploadCompleteResponse,
  UploadInitiateResponse,
} from "@/lib/types";
import { youtubeAllowed, youtubeProhibited } from "@/lib/policies";

const UPLOAD_BUCKET = "upload-audio";

function ensure<T>(value: T | null | undefined, message: string): T {
  if (value == null) {
    throw new Error(message);
  }

  return value;
}

function cosineSimilarity(a: number[] | null, b: number[] | null) {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let index = 0; index < a.length; index += 1) {
    dot += a[index]! * b[index]!;
    normA += a[index]! * a[index]!;
    normB += b[index]! * b[index]!;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function keywordScore(haystack: string, query: string) {
  if (!query.trim()) {
    return 0;
  }

  const normalizedHaystack = haystack.toLowerCase();
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return 0;
  }

  const matches = tokens.filter((token) => normalizedHaystack.includes(token)).length;
  return matches / tokens.length;
}

function parseVector(value: unknown) {
  if (Array.isArray(value)) {
    return value.map(Number);
  }

  return null;
}

function deriveTags(structuredFeatures: StructuredFeatures | null) {
  if (!structuredFeatures) {
    return {
      emotionTags: [] as string[],
      musicTags: [] as string[],
    };
  }

  return {
    emotionTags: structuredFeatures.mood,
    musicTags: [
      structuredFeatures.section_function,
      structuredFeatures.texture_density,
      structuredFeatures.harmonic_color,
    ],
  };
}

async function createSignedPreviewUrl(
  adminClient: SupabaseClient | null,
  objectPath: string | null,
) {
  if (!adminClient || !objectPath) {
    return null;
  }

  const { data, error } = await adminClient.storage
    .from(UPLOAD_BUCKET)
    .createSignedUrl(objectPath, 60 * 60);

  if (error) {
    return null;
  }

  return data.signedUrl;
}

async function mapSourceItem(
  row: Record<string, unknown>,
  adminClient: SupabaseClient | null,
): Promise<SourceItem> {
  const storageObjectPath = (row.storage_object_path as string | null) ?? null;
  const previewUrl =
    row.type === "upload" || row.type === "licensed_sample"
      ? await createSignedPreviewUrl(adminClient, storageObjectPath)
      : null;

  return {
    id: String(row.id),
    type: row.type as SourceItem["type"],
    title: String(row.title),
    artist: String(row.artist ?? ""),
    durationMs: Number(row.duration_ms ?? 0),
    rightsTier: row.rights_tier as SourceItem["rightsTier"],
    analysisPolicy: row.analysis_policy as SourceItem["analysisPolicy"],
    storagePolicy: row.storage_policy as SourceItem["storagePolicy"],
    playbackRef: String(row.playback_ref ?? ""),
    audioStoragePath: storageObjectPath,
    previewUrl,
    uploadStatus: (row.upload_status as SourceItem["uploadStatus"]) ?? "ready",
    createdAt: String(row.created_at ?? ""),
  };
}

function mapSelection(row: Record<string, unknown>): MomentSelection {
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    startMs: Number(row.start_ms ?? 0),
    endMs: Number(row.end_ms ?? 0),
    selectionMethod: row.selection_method as MomentSelection["selectionMethod"],
    capturedAt: String(row.captured_at ?? ""),
  };
}

function mapLikedMoment(
  row: Record<string, unknown>,
  sourcesById: Map<string, SourceItem>,
  selectionsById: Map<string, MomentSelection>,
): LikedMoment {
  const structuredFeatures =
    (row.structured_features_json as StructuredFeatures | null) ?? null;
  const fallbackTags = deriveTags(structuredFeatures);

  return {
    id: String(row.id),
    userId: String(row.user_id),
    sourceId: String(row.source_id),
    selectionId: String(row.selection_id),
    rawMemo: String(row.raw_memo),
    emotionTags: (row.emotion_tags as string[] | null) ?? fallbackTags.emotionTags,
    musicTags: (row.music_tags as string[] | null) ?? fallbackTags.musicTags,
    aiHypothesisText: String(row.ai_hypothesis_text ?? ""),
    structuredFeatures,
    embedding: parseVector(row.embedding),
    confidence: Number(row.confidence ?? 0),
    privacy: "private",
    source: sourcesById.get(String(row.source_id)),
    selection: selectionsById.get(String(row.selection_id)),
    createdAt: String(row.created_at ?? ""),
  };
}

function buildTasteMemoryProfile(likedMoments: LikedMoment[]): TasteMemory {
  if (likedMoments.length === 0) {
    return {
      ...EMPTY_TASTE_MEMORY,
      userId: "pending-user",
      retrievalIndexState: "ready",
      lastRefreshedAt: new Date().toISOString(),
    };
  }

  const counts = new Map<string, number>();
  for (const moment of likedMoments) {
    const tags = [...moment.emotionTags, ...moment.musicTags];
    for (const tag of tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  const vectors = likedMoments.map((moment) => moment.embedding).filter(Boolean) as number[][];
  const dimension = vectors[0]?.length ?? 0;
  const embeddingProfile =
    dimension > 0
      ? Array.from({ length: dimension }, (_, index) => {
          const total = vectors.reduce((sum, vector) => sum + vector[index]!, 0);
          return Number((total / vectors.length).toFixed(6));
        })
      : null;

  const clusterSignatures = [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([tag]) => tag);

  return {
    userId: likedMoments[0]!.userId,
    profileSummary: `最近の好みは ${clusterSignatures.join(" / ")} を中心にまとまっています。`,
    clusterSignatures,
    embeddingProfile,
    retrievalIndexState: "ready",
    lastRefreshedAt: new Date().toISOString(),
  };
}

export async function getBootstrapPayload(input: {
  supabase: SupabaseClient;
  adminClient: SupabaseClient | null;
  userId: string;
  userEmail: string;
}): Promise<BootstrapPayload> {
  const [sourcesResponse, selectionsResponse, likedMomentsResponse, profileResponse] =
    await Promise.all([
      input.supabase
        .from("source_items")
        .select("*")
        .eq("user_id", input.userId)
        .order("created_at", { ascending: false }),
      input.supabase
        .from("moment_selections")
        .select("*")
        .eq("user_id", input.userId)
        .order("captured_at", { ascending: false }),
      input.supabase
        .from("liked_moments")
        .select("*")
        .eq("user_id", input.userId)
        .order("created_at", { ascending: false }),
      input.supabase
        .from("taste_memory_profiles")
        .select("*")
        .eq("user_id", input.userId)
        .maybeSingle(),
    ]);

  const sourceRows = ensure(sourcesResponse.data, sourcesResponse.error?.message ?? "Failed to load sources");
  const selectionRows = ensure(
    selectionsResponse.data,
    selectionsResponse.error?.message ?? "Failed to load selections",
  );
  const likedMomentRows = ensure(
    likedMomentsResponse.data,
    likedMomentsResponse.error?.message ?? "Failed to load liked moments",
  );

  const sources = await Promise.all(
    sourceRows.map((row) => mapSourceItem(row, input.adminClient)),
  );
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const selections = selectionRows.map((row) => mapSelection(row));
  const selectionsById = new Map(selections.map((selection) => [selection.id, selection]));
  const likedMoments = likedMomentRows.map((row) =>
    mapLikedMoment(row, sourcesById, selectionsById),
  );

  const tasteMemory = profileResponse.data
    ? {
        userId: String(profileResponse.data.user_id),
        profileSummary: String(profileResponse.data.profile_summary),
        clusterSignatures: (profileResponse.data.cluster_signatures as string[]) ?? [],
        embeddingProfile: parseVector(profileResponse.data.embedding_profile),
        retrievalIndexState:
          (profileResponse.data.retrieval_index_state as TasteMemory["retrievalIndexState"]) ??
          "ready",
        lastRefreshedAt: String(profileResponse.data.last_refreshed_at),
      }
    : buildTasteMemoryProfile(likedMoments);

  return {
    sources,
    likedMoments,
    tasteMemory,
    policies: {
      youtubeAllowed,
      youtubeProhibited,
    },
    auth: {
      userEmail: input.userEmail,
    },
  };
}

export async function createUploadSourceDraft(input: {
  supabase: SupabaseClient;
  userId: string;
  type: SourceItem["type"];
  title: string;
  artist: string;
  filename: string;
}): Promise<UploadInitiateResponse> {
  const sourceId = crypto.randomUUID();
  const safeFileName = input.filename.replace(/[^\w.-]+/g, "_");
  const objectPath = `${input.userId}/${sourceId}/${safeFileName}`;

  const { data, error } = await input.supabase
    .from("source_items")
    .insert({
      id: sourceId,
      user_id: input.userId,
      type: input.type,
      title: input.title,
      artist: input.artist,
      duration_ms: 0,
      rights_tier: input.type === "licensed_sample" ? "licensed" : "user_owned",
      analysis_policy: "full",
      storage_policy:
        input.type === "licensed_sample"
          ? "licensed_audio_storage"
          : "owned_audio_storage",
      playback_ref: input.filename,
      storage_object_path: objectPath,
      upload_status: "pending",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create upload source");
  }

  return {
    source: {
      id: String(data.id),
      type: input.type,
      title: String(data.title),
      artist: String(data.artist),
      durationMs: Number(data.duration_ms ?? 0),
      rightsTier: input.type === "licensed_sample" ? "licensed" : "user_owned",
      analysisPolicy: "full",
      storagePolicy:
        input.type === "licensed_sample"
          ? "licensed_audio_storage"
          : "owned_audio_storage",
      playbackRef: String(data.playback_ref),
      audioStoragePath: objectPath,
      uploadStatus: "pending",
      previewUrl: null,
      createdAt: String(data.created_at),
    },
    objectPath,
  };
}

export async function completeUploadSource(input: {
  supabase: SupabaseClient;
  adminClient: SupabaseClient | null;
  userId: string;
  sourceId: string;
  durationMs: number;
}): Promise<UploadCompleteResponse> {
  const { data, error } = await input.supabase
    .from("source_items")
    .update({
      duration_ms: input.durationMs,
      upload_status: "ready",
    })
    .eq("id", input.sourceId)
    .eq("user_id", input.userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to finalize upload source");
  }

  return {
    source: await mapSourceItem(data, input.adminClient),
  };
}

export async function createYoutubeSource(input: {
  supabase: SupabaseClient;
  userId: string;
  title: string;
  artist: string;
  playbackRef: string;
  durationMs: number;
}) {
  const { data, error } = await input.supabase
    .from("source_items")
    .insert({
      user_id: input.userId,
      type: "youtube",
      title: input.title,
      artist: input.artist,
      duration_ms: input.durationMs,
      rights_tier: "youtube_embed_only",
      analysis_policy: "light",
      storage_policy: "no_audio_persistence",
      playback_ref: input.playbackRef,
      upload_status: "ready",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create YouTube source");
  }

  return {
    source: await mapSourceItem(data, null),
  };
}

export async function createLikedMomentRecord(input: {
  supabase: SupabaseClient;
  userId: string;
  sourceId: string;
  startMs: number;
  endMs: number;
  selectionMethod: MomentSelection["selectionMethod"];
  rawMemo: string;
}) {
  const selectionId = crypto.randomUUID();

  const { error: selectionError } = await input.supabase.from("moment_selections").insert({
    id: selectionId,
    user_id: input.userId,
    source_id: input.sourceId,
    start_ms: input.startMs,
    end_ms: input.endMs,
    selection_method: input.selectionMethod,
  });

  if (selectionError) {
    throw new Error(selectionError.message);
  }

  const { data, error } = await input.supabase
    .from("liked_moments")
    .insert({
      user_id: input.userId,
      source_id: input.sourceId,
      selection_id: selectionId,
      raw_memo: input.rawMemo,
      ai_hypothesis_text: "",
      structured_features_json: null,
      emotion_tags: [],
      music_tags: [],
      confidence: 0,
      privacy: "private",
      embedding: null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create liked moment");
  }

  return {
    likedMomentId: String(data.id),
    selectionId,
  };
}

export async function getLikedMomentForInterpretation(input: {
  supabase: SupabaseClient;
  userId: string;
  momentId: string;
}) {
  const { data, error } = await input.supabase
    .from("liked_moments")
    .select("*, source_items(*), moment_selections(*)")
    .eq("id", input.momentId)
    .eq("user_id", input.userId)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to load liked moment for interpretation");
  }

  return data as Record<string, unknown> & {
    source_items: Record<string, unknown>;
    moment_selections: Record<string, unknown>;
  };
}

export async function persistInterpretation(input: {
  supabase: SupabaseClient;
  userId: string;
  momentId: string;
  aiHypothesisText: string;
  structuredFeatures: StructuredFeatures;
  embedding: number[];
}) {
  const tags = deriveTags(input.structuredFeatures);

  const { error } = await input.supabase
    .from("liked_moments")
    .update({
      ai_hypothesis_text: input.aiHypothesisText,
      structured_features_json: input.structuredFeatures,
      emotion_tags: tags.emotionTags,
      music_tags: tags.musicTags,
      confidence: input.structuredFeatures.confidence,
      embedding: input.embedding,
    })
    .eq("id", input.momentId)
    .eq("user_id", input.userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function refreshTasteMemoryProfile(input: {
  supabase: SupabaseClient;
  adminClient: SupabaseClient | null;
  userId: string;
  userEmail: string;
}) {
  const payload = await getBootstrapPayload(input);
  const profile = buildTasteMemoryProfile(payload.likedMoments);

  const { error } = await input.supabase.from("taste_memory_profiles").upsert({
    user_id: input.userId,
    profile_summary: profile.profileSummary,
    cluster_signatures: profile.clusterSignatures,
    embedding_profile: profile.embeddingProfile,
    retrieval_index_state: profile.retrievalIndexState,
    last_refreshed_at: profile.lastRefreshedAt,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function searchLikedMoments(input: {
  supabase: SupabaseClient;
  adminClient: SupabaseClient | null;
  userId: string;
  userEmail: string;
  query: string;
  queryEmbedding: number[] | null;
}) {
  const payload = await getBootstrapPayload(input);
  const query = input.query.trim();

  if (!query && !input.queryEmbedding) {
    return payload.likedMoments;
  }

  return payload.likedMoments
    .map((moment) => {
      const haystack = [
        moment.rawMemo,
        moment.aiHypothesisText,
        ...moment.emotionTags,
        ...moment.musicTags,
        ...(moment.structuredFeatures?.mood ?? []),
        moment.structuredFeatures?.summary ?? "",
        moment.structuredFeatures?.energy_curve ?? "",
      ].join(" ");

      return {
        moment,
        score:
          keywordScore(haystack, query) * 0.45 +
          cosineSimilarity(moment.embedding, input.queryEmbedding) * 0.55,
      };
    })
    .filter((item) => item.score > 0 || !query)
    .sort((left, right) => right.score - left.score)
    .map((item) => item.moment);
}

export async function createGenerationSessionRecord(input: {
  supabase: SupabaseClient;
  userId: string;
  selectedMomentIds: string[];
  generationGoal: string;
}) {
  const { data, error } = await input.supabase
    .from("liked_moments")
    .select("*")
    .in("id", input.selectedMomentIds)
    .eq("user_id", input.userId);

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to load selected moments");
  }

  const moments = data.map((row) => ({
    id: String(row.id),
    structuredFeatures:
      (row.structured_features_json as StructuredFeatures | null) ?? null,
  }));

  const generationContext = buildGenerationContext({ moments });
  const notePattern =
    generationContext.harmonic_color === "wistful_minor"
      ? [57, 60, 64, 67, 64, 60, 62, 64]
      : [60, 64, 67, 72, 67, 64, 62, 64];
  const styleImitationFlag = /(米津|ado|taylor|drake|宇多田|coldplay)/i.test(
    input.generationGoal,
  );

  const { data: sessionData, error: sessionError } = await input.supabase
    .from("generation_sessions")
    .insert({
      user_id: input.userId,
      selected_moment_ids: input.selectedMomentIds,
      generation_goal: input.generationGoal,
      constraints: generationContext.negative_constraints,
      status: "ready",
      output_audio_url: null,
      reflection_explanation: `This fragment emphasizes ${generationContext.mood_targets.join(", ")} while staying abstract.`,
      generation_context: generationContext,
      note_pattern: notePattern,
    })
    .select("*")
    .single();

  if (sessionError || !sessionData) {
    throw new Error(sessionError?.message ?? "Failed to create generation session");
  }

  const { data: reviewData, error: reviewError } = await input.supabase
    .from("safety_reviews")
    .insert({
      generation_session_id: sessionData.id,
      risk_score: styleImitationFlag ? 0.88 : 0.19,
      similarity_flags: styleImitationFlag
        ? ["artist-style reference detected"]
        : ["abstract-feature-only generation"],
      style_imitation_flag: styleImitationFlag,
      manual_review_status: styleImitationFlag ? "review_required" : "not_needed",
    })
    .select("*")
    .single();

  if (reviewError || !reviewData) {
    throw new Error(reviewError?.message ?? "Failed to create safety review");
  }

  const session: GenerationSession = {
    id: String(sessionData.id),
    userId: String(sessionData.user_id),
    selectedMomentIds: (sessionData.selected_moment_ids as string[]) ?? [],
    generationGoal: String(sessionData.generation_goal),
    constraints: (sessionData.constraints as string[]) ?? [],
    status: "ready",
    outputAudioUrl: (sessionData.output_audio_url as string | null) ?? null,
    reflectionExplanation: String(sessionData.reflection_explanation),
    generationContext: sessionData.generation_context as GenerationSession["generationContext"],
    notePattern: (sessionData.note_pattern as number[]) ?? [],
    safetyResultId: String(reviewData.id),
    createdAt: String(sessionData.created_at),
  };

  const review: SafetyReview = {
    id: String(reviewData.id),
    generationSessionId: String(reviewData.generation_session_id),
    riskScore: Number(reviewData.risk_score),
    similarityFlags: (reviewData.similarity_flags as string[]) ?? [],
    styleImitationFlag: Boolean(reviewData.style_imitation_flag),
    manualReviewStatus: reviewData.manual_review_status as SafetyReview["manualReviewStatus"],
  };

  return { session, review };
}
