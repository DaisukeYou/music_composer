import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createLikedMomentRecord } from "@/lib/repository";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    sourceId: string;
    startMs: number;
    endMs: number;
    selectionMethod: "text" | "slider" | "waveform_region";
    rawMemo: string;
  };

  const payload = await createLikedMomentRecord({
    supabase,
    userId: user.id,
    sourceId: body.sourceId,
    startMs: body.startMs,
    endMs: body.endMs,
    selectionMethod: body.selectionMethod,
    rawMemo: body.rawMemo,
  });

  return NextResponse.json(payload);
}
