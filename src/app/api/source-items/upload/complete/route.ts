import { NextResponse } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { completeUploadSource } from "@/lib/repository";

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
    durationMs: number;
  };

  const payload = await completeUploadSource({
    supabase,
    adminClient: process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseAdminClient()
      : null,
    userId: user.id,
    sourceId: body.sourceId,
    durationMs: body.durationMs,
  });

  return NextResponse.json(payload);
}
