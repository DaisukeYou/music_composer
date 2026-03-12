import Ajv from "ajv";
import OpenAI from "openai";

import { getServerEnv } from "@/lib/env";
import { STRUCTURED_FEATURES_SCHEMA } from "@/lib/schemas";
import type { SourceItem, StructuredFeatures } from "@/lib/types";

const ajv = new Ajv({ allErrors: true, strict: false });
const validateStructuredFeatures = ajv.compile(STRUCTURED_FEATURES_SCHEMA.schema);

const INTERPRET_MODEL = "gpt-4.1-mini";
export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;

function getOpenAiClient() {
  const env = getServerEnv();
  if (!env.openAiApiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  return new OpenAI({ apiKey: env.openAiApiKey });
}

function buildInterpretationPrompt(input: {
  source: SourceItem;
  memo: string;
  startMs: number;
  endMs: number;
}) {
  const timeRange = `${(input.startMs / 1000).toFixed(1)}s-${(input.endMs / 1000).toFixed(1)}s`;
  const isYoutube = input.source.type === "youtube";

  return [
    "You are interpreting a user's liked musical moment.",
    "You must return JSON only, strictly matching the provided schema.",
    "Do not invent access to raw audio when policy forbids it.",
    isYoutube
      ? "This is a YouTube source. You only have the user's memo and time context. Do not claim waveform, clip, or audio-derived evidence."
      : "This is an owned or licensed upload. You may describe likely musical characteristics, but stay grounded and avoid overclaiming.",
    `Source title: ${input.source.title}`,
    `Source artist: ${input.source.artist}`,
    `Source type: ${input.source.type}`,
    `Time range: ${timeRange}`,
    `User memo: ${input.memo}`,
    `Policy note must clearly state: ${
      isYoutube
        ? "memo and time context only; no audio was downloaded or persisted"
        : "owned or licensed source; richer interpretation is permitted for MVP uploads"
    }`,
  ].join("\n");
}

function buildHypothesis(structured: StructuredFeatures) {
  return `この瞬間は「${structured.summary}」として記憶されやすく、特に ${structured.energy_curve} と ${structured.harmonic_color} が魅力の核です。`;
}

export async function interpretLikedMomentWithModel(input: {
  source: SourceItem;
  memo: string;
  startMs: number;
  endMs: number;
}) {
  const client = getOpenAiClient();
  const prompt = buildInterpretationPrompt(input);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await client.responses.create({
      model: INTERPRET_MODEL,
      input: prompt,
      text: {
        format: {
          type: "json_schema",
          name: STRUCTURED_FEATURES_SCHEMA.name,
          schema: STRUCTURED_FEATURES_SCHEMA.schema,
          strict: true,
        },
      },
    } as never);

    const outputText = (response as { output_text?: string }).output_text ?? "";
    const parsed = JSON.parse(outputText) as StructuredFeatures;
    const valid = validateStructuredFeatures(parsed);

    if (valid) {
      const embeddingInput = [
        input.memo,
        parsed.summary,
        ...parsed.mood,
        parsed.energy_curve,
        parsed.harmonic_color,
        parsed.section_function,
      ].join("\n");
      const embeddingResponse = await client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: embeddingInput,
      });
      const embedding = embeddingResponse.data[0]?.embedding;

      if (!embedding || embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error("Embedding dimensions did not match 1536");
      }

      return {
        structuredFeatures: parsed,
        aiHypothesisText: buildHypothesis(parsed),
        embedding,
      };
    }
  }

  throw new Error("Structured output validation failed after retry");
}
