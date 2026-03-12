import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createGenerationSessionRecord } from "@/lib/repository";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    selectedMomentIds: string[];
    generationGoal: string;
  };

  const payload = await createGenerationSessionRecord({
    supabase,
    userId: user.id,
    selectedMomentIds: body.selectedMomentIds,
    generationGoal: body.generationGoal,
  });

  return NextResponse.json(payload);
}
