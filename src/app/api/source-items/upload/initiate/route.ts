import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createUploadSourceDraft } from "@/lib/repository";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    type: "upload" | "licensed_sample";
    title: string;
    artist: string;
    filename: string;
  };

  const payload = await createUploadSourceDraft({
    supabase,
    userId: user.id,
    type: body.type,
    title: body.title,
    artist: body.artist,
    filename: body.filename,
  });

  return NextResponse.json(payload);
}
