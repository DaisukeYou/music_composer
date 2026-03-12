import type { GenerationContext, StructuredFeatures } from "@/lib/types";

export const STRUCTURED_FEATURES_SCHEMA = {
  name: "structured_features_json",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "schema_version",
      "evidence_basis",
      "policy_note",
      "summary",
      "mood",
      "energy_curve",
      "tempo_feel",
      "section_function",
      "instrumentation",
      "texture_density",
      "rhythmic_profile",
      "harmonic_color",
      "standout_elements",
      "negative_constraints",
      "confidence",
    ],
    properties: {
      schema_version: { type: "string", const: "1.0" },
      evidence_basis: {
        type: "string",
        enum: [
          "memo_and_time_context",
          "owned_or_licensed_audio_plus_memo",
        ],
      },
      policy_note: { type: "string", minLength: 1 },
      summary: { type: "string", minLength: 1 },
      mood: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", minLength: 1 },
      },
      energy_curve: { type: "string", minLength: 1 },
      tempo_feel: { type: "string", minLength: 1 },
      section_function: {
        type: "string",
        enum: [
          "intro",
          "verse",
          "pre_chorus",
          "chorus",
          "post_chorus",
          "bridge",
          "drop",
          "outro",
          "motif_reveal",
          "transition",
          "unknown",
        ],
      },
      instrumentation: {
        type: "array",
        minItems: 0,
        maxItems: 6,
        items: { type: "string", minLength: 1 },
      },
      texture_density: {
        type: "string",
        enum: ["sparse", "medium", "dense"],
      },
      rhythmic_profile: { type: "string", minLength: 1 },
      harmonic_color: {
        type: "string",
        enum: [
          "bright_major",
          "wistful_minor",
          "dark_minor",
          "ambiguous_modal",
          "tense",
          "neutral",
        ],
      },
      standout_elements: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", minLength: 1 },
      },
      negative_constraints: {
        type: "array",
        minItems: 0,
        maxItems: 6,
        items: { type: "string", minLength: 1 },
      },
      confidence: { type: "number", minimum: 0, maximum: 1 },
    },
  },
} as const;

export const GENERATION_CONTEXT_SCHEMA = {
  name: "generation_context",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "schema_version",
      "source_moment_ids",
      "mood_targets",
      "energy_profile",
      "tempo_band",
      "section_goal",
      "instrumentation_palette",
      "texture_density",
      "rhythmic_profile",
      "harmonic_color",
      "negative_constraints",
      "explanation_focus",
    ],
    properties: {
      schema_version: { type: "string", const: "1.0" },
      source_moment_ids: {
        type: "array",
        minItems: 1,
        items: { type: "string", minLength: 1 },
      },
      mood_targets: {
        type: "array",
        minItems: 1,
        items: { type: "string", minLength: 1 },
      },
      energy_profile: { type: "string", minLength: 1 },
      tempo_band: { type: "string", minLength: 1 },
      section_goal: { type: "string", minLength: 1 },
      instrumentation_palette: {
        type: "array",
        minItems: 0,
        items: { type: "string", minLength: 1 },
      },
      texture_density: {
        type: "string",
        enum: ["sparse", "medium", "dense"],
      },
      rhythmic_profile: { type: "string", minLength: 1 },
      harmonic_color: {
        type: "string",
        enum: [
          "bright_major",
          "wistful_minor",
          "dark_minor",
          "ambiguous_modal",
          "tense",
          "neutral",
        ],
      },
      negative_constraints: {
        type: "array",
        items: { type: "string", minLength: 1 },
      },
      explanation_focus: {
        type: "array",
        items: { type: "string", minLength: 1 },
      },
    },
  },
} as const;

export const EMPTY_TASTE_MEMORY = {
  userId: "",
  profileSummary:
    "まだ Taste Memory は空です。最初の LikedMoment を保存すると好みの地図が育ちます。",
  clusterSignatures: [],
  embeddingProfile: null,
  retrievalIndexState: "pending",
  lastRefreshedAt: new Date(0).toISOString(),
};

export function buildGenerationContext(input: {
  moments: Array<{
    id: string;
    structuredFeatures: StructuredFeatures | null;
  }>;
}): GenerationContext {
  const features = input.moments
    .map((moment) => moment.structuredFeatures)
    .filter(Boolean) as StructuredFeatures[];

  const first = features[0];

  return {
    schema_version: "1.0",
    source_moment_ids: input.moments.map((moment) => moment.id),
    mood_targets: [...new Set(features.flatMap((feature) => feature.mood))],
    energy_profile: first?.energy_curve ?? "steady rise",
    tempo_band: first?.tempo_feel ?? "mid",
    section_goal: "8-16 bar original instrumental sketch",
    instrumentation_palette: [
      ...new Set(features.flatMap((feature) => feature.instrumentation)),
    ],
    texture_density: first?.texture_density ?? "medium",
    rhythmic_profile: first?.rhythmic_profile ?? "steady pulse",
    harmonic_color: first?.harmonic_color ?? "neutral",
    negative_constraints: [
      "avoid direct melodic quoting",
      "avoid artist imitation",
    ],
    explanation_focus: [
      "show which moods and section functions were carried over",
      "explain why the fragment stays abstract",
    ],
  };
}
