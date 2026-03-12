import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createYoutubeSource } from "@/lib/repository";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    title: string;
    artist: string;
    playbackRef: string;
    durationMs: number;
  };

  const payload = await createYoutubeSource({
    supabase,
    userId: user.id,
    title: body.title,
    artist: body.artist,
    playbackRef: body.playbackRef,
    durationMs: body.durationMs,
  });

  return NextResponse.json(payload);
}
