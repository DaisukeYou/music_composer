export type SourceType = "upload" | "youtube" | "licensed_sample";

export type AnalysisPolicy = "light" | "full";

export type StoragePolicy =
  | "no_audio_persistence"
  | "owned_audio_storage"
  | "licensed_audio_storage";

export type SelectionMethod = "text" | "slider" | "waveform_region";

export type EvidenceBasis =
  | "memo_and_time_context"
  | "owned_or_licensed_audio_plus_memo";

export type SectionFunction =
  | "intro"
  | "verse"
  | "pre_chorus"
  | "chorus"
  | "post_chorus"
  | "bridge"
  | "drop"
  | "outro"
  | "motif_reveal"
  | "transition"
  | "unknown";

export type TextureDensity = "sparse" | "medium" | "dense";

export type HarmonicColor =
  | "bright_major"
  | "wistful_minor"
  | "dark_minor"
  | "ambiguous_modal"
  | "tense"
  | "neutral";

export type StructuredFeatures = {
  schema_version: "1.0";
  evidence_basis: EvidenceBasis;
  policy_note: string;
  summary: string;
  mood: string[];
  energy_curve: string;
  tempo_feel: string;
  section_function: SectionFunction;
  instrumentation: string[];
  texture_density: TextureDensity;
  rhythmic_profile: string;
  harmonic_color: HarmonicColor;
  standout_elements: string[];
  negative_constraints: string[];
  confidence: number;
};

export type GenerationContext = {
  schema_version: "1.0";
  source_moment_ids: string[];
  mood_targets: string[];
  energy_profile: string;
  tempo_band: string;
  section_goal: string;
  instrumentation_palette: string[];
  texture_density: TextureDensity;
  rhythmic_profile: string;
  harmonic_color: HarmonicColor;
  negative_constraints: string[];
  explanation_focus: string[];
};

export type SourceItem = {
  id: string;
  type: SourceType;
  title: string;
  artist: string;
  durationMs: number;
  rightsTier: "user_owned" | "youtube_embed_only" | "licensed";
  analysisPolicy: AnalysisPolicy;
  storagePolicy: StoragePolicy;
  playbackRef: string;
  audioStoragePath?: string | null;
  previewUrl?: string | null;
  uploadStatus?: "pending" | "ready";
  createdAt?: string;
};

export type MomentSelection = {
  id: string;
  sourceId: string;
  startMs: number;
  endMs: number;
  selectionMethod: SelectionMethod;
  capturedAt: string;
};

export type LikedMoment = {
  id: string;
  userId: string;
  sourceId: string;
  selectionId: string;
  rawMemo: string;
  emotionTags: string[];
  musicTags: string[];
  aiHypothesisText: string;
  structuredFeatures: StructuredFeatures | null;
  embedding: number[] | null;
  confidence: number;
  privacy: "private";
  selection?: MomentSelection;
  source?: SourceItem;
  createdAt?: string;
};

export type TasteMemory = {
  userId: string;
  profileSummary: string;
  clusterSignatures: string[];
  embeddingProfile: number[] | null;
  retrievalIndexState: "pending" | "mock_ready" | "ready";
  lastRefreshedAt: string;
};

export type SafetyReview = {
  id: string;
  generationSessionId: string;
  riskScore: number;
  similarityFlags: string[];
  styleImitationFlag: boolean;
  manualReviewStatus: "not_needed" | "review_required";
};

export type GenerationSession = {
  id: string;
  userId: string;
  selectedMomentIds: string[];
  generationGoal: string;
  constraints: string[];
  status: "ready";
  outputAudioUrl: string | null;
  reflectionExplanation: string;
  generationContext: GenerationContext;
  notePattern: number[];
  safetyResultId: string;
  createdAt?: string;
};

export type BootstrapPayload = {
  sources: SourceItem[];
  likedMoments: LikedMoment[];
  tasteMemory: TasteMemory;
  policies: {
    youtubeAllowed: string[];
    youtubeProhibited: string[];
  };
  auth: {
    userEmail: string;
  };
};

export type UploadInitiateResponse = {
  source: SourceItem;
  objectPath: string;
};

export type UploadCompleteResponse = {
  source: SourceItem;
};
