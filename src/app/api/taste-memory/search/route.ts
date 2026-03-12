import { NextResponse } from "next/server";

import { hasOpenAiEnv, hasSupabaseEnv } from "@/lib/env";
import { EMBEDDING_MODEL } from "@/lib/interpretation";
import OpenAI from "openai";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { searchLikedMoments } from "@/lib/repository";

export async function GET(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase environment variables are missing." },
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

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query") ?? "";
  let queryEmbedding: number[] | null = null;

  if (query.trim() && hasOpenAiEnv()) {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const embeddingResponse = await client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: query,
    });
    queryEmbedding = embeddingResponse.data[0]?.embedding ?? null;
  }

  const likedMoments = await searchLikedMoments({
    supabase,
    adminClient: process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseAdminClient()
      : null,
    userId: user.id,
    userEmail: user.email ?? "",
    query,
    queryEmbedding,
  });

  return NextResponse.json({ likedMoments });
}
