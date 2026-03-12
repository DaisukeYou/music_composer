"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type {
  BootstrapPayload,
  GenerationSession,
  LikedMoment,
  SafetyReview,
  SourceItem,
  UploadCompleteResponse,
  UploadInitiateResponse,
} from "@/lib/types";
import { extractYouTubeVideoId, formatTime, parseTimeRange } from "@/lib/utils";

type AuthState = "checking" | "signed_out" | "signed_in";

type WaveSurferLike = {
  destroy: () => void;
  playPause: () => void;
  on: (event: "ready", callback: () => void) => void;
};

type WaveSurferRegionLike = {
  start: number;
  end: number;
  on: (event: "update-end", callback: () => void) => void;
};

type RegionsPluginLike = {
  addRegion: (options: {
    start: number;
    end: number;
    color: string;
    drag: boolean;
    resize: boolean;
  }) => WaveSurferRegionLike;
};

function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#8e7046]">
        {eyebrow}
      </p>
      <h2 className="text-2xl font-semibold tracking-tight text-[#112019]">
        {title}
      </h2>
      <p className="max-w-2xl text-sm leading-6 text-[#4d5b54]">{description}</p>
    </div>
  );
}

async function readJson<T>(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init);

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? `Request failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

async function getAudioDurationMs(file: File) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.src = objectUrl;
      audio.onloadedmetadata = () => resolve(audio.duration * 1000);
      audio.onerror = () => reject(new Error("Failed to read audio duration"));
    });
    return Math.max(Math.round(duration), 1_000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MomentuneStudio() {
  const envReady = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  const supabase = useMemo(
    () => (envReady ? getSupabaseBrowserClient() : null),
    [envReady],
  );

  const [authState, setAuthState] = useState<AuthState>(envReady ? "checking" : "signed_out");
  const [email, setEmail] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [statusMessage, setStatusMessage] = useState("Initializing...");
  const [isBusy, setIsBusy] = useState(false);
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [selectedMomentIds, setSelectedMomentIds] = useState<string[]>([]);
  const [selectionMethod, setSelectionMethod] = useState<"text" | "slider" | "waveform_region">(
    "text",
  );
  const [rangeText, setRangeText] = useState("0:42-0:51");
  const [startSeconds, setStartSeconds] = useState(42);
  const [endSeconds, setEndSeconds] = useState(51);
  const [memo, setMemo] = useState("このサビ前の上がり方が好き。少し切ないのに前向き。");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LikedMoment[]>([]);
  const [generationGoal, setGenerationGoal] = useState(
    "夜の移動中に聴きたい、前向きだけど少し切ない8小節の断片",
  );
  const [generationResult, setGenerationResult] = useState<GenerationSession | null>(null);
  const [safetyReview, setSafetyReview] = useState<SafetyReview | null>(null);
  const [sourceType, setSourceType] = useState<SourceItem["type"]>("youtube");
  const [sourceTitle, setSourceTitle] = useState("New Reference");
  const [sourceArtist, setSourceArtist] = useState("Unknown Artist");
  const [youtubeUrl, setYoutubeUrl] = useState("https://www.youtube.com/watch?v=jfKfPfyJRdk");
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [localPreviewMap, setLocalPreviewMap] = useState<Record<string, string>>({});
  const [waveformStatus, setWaveformStatus] = useState("Upload a source to enable waveform selection.");
  const [isWaveformReady, setIsWaveformReady] = useState(false);
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const wavesurferRef = useRef<WaveSurferLike | null>(null);
  const regionsPluginRef = useRef<RegionsPluginLike | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const selectionBoundsRef = useRef({ startSeconds, endSeconds });

  async function loadBootstrap() {
    const payload = await readJson<BootstrapPayload>("/api/bootstrap");
    setBootstrap(payload);
    setSearchResults(payload.likedMoments);
    setSelectedSourceId((current) => current || payload.sources[0]?.id || "");
    setSelectedMomentIds((current) =>
      current.length > 0 ? current : payload.likedMoments.slice(0, 2).map((item) => item.id),
    );
    setStatusMessage("Taste Memory synced from Supabase.");
  }

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let active = true;

    async function checkSession() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) {
        return;
      }

      if (user) {
        setAuthState("signed_in");
        await loadBootstrap().catch((error: unknown) => {
          setStatusMessage(error instanceof Error ? error.message : "Bootstrap failed");
        });
      } else {
        setAuthState("signed_out");
      }
    }

    void checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event: AuthChangeEvent, session: Session | null) => {
        setAuthState(session?.user ? "signed_in" : "signed_out");
        if (session?.user) {
          void loadBootstrap();
        }
      },
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const sources = bootstrap?.sources ?? [];
  const likedMoments = bootstrap?.likedMoments ?? [];
  const selectedSource = sources.find((source) => source.id === selectedSourceId) ?? null;
  const selectedUploadPreviewUrl =
    (selectedSource?.id && localPreviewMap[selectedSource.id]) ||
    selectedSource?.previewUrl ||
    "";
  const durationSeconds = Math.floor((selectedSource?.durationMs ?? 180_000) / 1000);
  const youtubeVideoId =
    selectedSource?.type === "youtube"
      ? extractYouTubeVideoId(selectedSource.playbackRef)
      : extractYouTubeVideoId(youtubeUrl);

  useEffect(() => {
    selectionBoundsRef.current = { startSeconds, endSeconds };
  }, [startSeconds, endSeconds]);

  useEffect(() => {
    if (selectedSource?.type !== "upload" && selectedSource?.type !== "licensed_sample") {
      setIsWaveformReady(false);
      setWaveformStatus(
        selectedSource?.type === "youtube"
          ? "YouTube has no waveform-rendering code path."
          : "Upload a source to enable waveform selection.",
      );
      wavesurferRef.current?.destroy?.();
      wavesurferRef.current = null;
      regionsPluginRef.current = null;
      return;
    }

    if (!selectedUploadPreviewUrl || !waveformContainerRef.current) {
      setWaveformStatus("Select or reload an upload source to render its waveform.");
      return;
    }

    let cancelled = false;
    setWaveformStatus("Loading waveform...");

    void Promise.all([
      import("wavesurfer.js"),
      import("wavesurfer.js/dist/plugins/regions.esm.js"),
    ]).then(([WaveSurferModule, RegionsModule]) => {
      if (cancelled || !waveformContainerRef.current) {
        return;
      }

      wavesurferRef.current?.destroy?.();
      const RegionsPlugin = RegionsModule.default.create() as RegionsPluginLike;
      regionsPluginRef.current = RegionsPlugin;

      const instance = WaveSurferModule.default.create({
        container: waveformContainerRef.current,
        url: selectedUploadPreviewUrl,
        waveColor: "#ccb188",
        progressColor: "#1d5c4c",
        cursorColor: "#112019",
        height: 140,
        barWidth: 3,
        barGap: 2,
        normalize: true,
        plugins: [RegionsPlugin as never],
      });

      wavesurferRef.current = instance as WaveSurferLike;

      instance.on("ready", () => {
        if (cancelled) {
          return;
        }
        setIsWaveformReady(true);
        setWaveformStatus("Waveform ready. Drag the region to set the moment.");
        const initialBounds = selectionBoundsRef.current;
        const region = RegionsPlugin.addRegion({
          start: Math.max(initialBounds.startSeconds, 0),
          end: Math.max(
            initialBounds.endSeconds,
            Math.max(initialBounds.startSeconds + 1, 1),
          ),
          color: "rgba(29, 92, 76, 0.28)",
          drag: true,
          resize: true,
        });

        region.on("update-end", () => {
          setSelectionMethod("waveform_region");
          setStartSeconds(Math.floor(region.start));
          setEndSeconds(Math.ceil(region.end));
          setRangeText(`${formatTime(region.start)}-${formatTime(region.end)}`);
        });
      });
    });

    return () => {
      cancelled = true;
      wavesurferRef.current?.destroy?.();
      wavesurferRef.current = null;
      regionsPluginRef.current = null;
      setIsWaveformReady(false);
    };
  }, [selectedSource?.id, selectedSource?.type, selectedUploadPreviewUrl]);

  async function handleMagicLink() {
    if (!supabase) {
      return;
    }

    setIsBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        throw error;
      }

      setAuthMessage("Magic link sent. Open the email and come back here.");
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Failed to send magic link");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) {
      return;
    }

    await supabase.auth.signOut();
    setBootstrap(null);
    setSearchResults([]);
    setSelectedMomentIds([]);
    setAuthState("signed_out");
  }

  function applyRangeText() {
    const parsed = parseTimeRange(rangeText);

    if (!parsed) {
      setStatusMessage("Time range format must look like 0:42-0:51");
      return;
    }

    setSelectionMethod("text");
    setStartSeconds(parsed.start);
    setEndSeconds(parsed.end);
    setStatusMessage(`Applied time range ${rangeText}`);
  }

  async function handleSourceCreate() {
    try {
      setIsBusy(true);

      if (sourceType === "youtube") {
        const response = await readJson<{ source: SourceItem }>("/api/source-items/youtube", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: sourceTitle,
            artist: sourceArtist,
            playbackRef: youtubeUrl,
            durationMs: 224_000,
          }),
        });
        await loadBootstrap();
        setSelectedSourceId(response.source.id);
        setStatusMessage(`YouTube source created: ${response.source.title}`);
        return;
      }

      if (!supabase || !selectedUploadFile) {
        setStatusMessage("Choose an upload audio file first.");
        return;
      }

      const initiate = await readJson<UploadInitiateResponse>(
        "/api/source-items/upload/initiate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: sourceType,
            title: sourceTitle || selectedUploadFile.name,
            artist: sourceArtist,
            filename: selectedUploadFile.name,
          }),
        },
      );

      const localBlobUrl = URL.createObjectURL(selectedUploadFile);
      const { error: uploadError } = await supabase.storage
        .from("upload-audio")
        .upload(initiate.objectPath, selectedUploadFile, {
          upsert: true,
          contentType: selectedUploadFile.type || "audio/mpeg",
        });

      if (uploadError) {
        throw uploadError;
      }

      const durationMs = await getAudioDurationMs(selectedUploadFile);
      const complete = await readJson<UploadCompleteResponse>(
        "/api/source-items/upload/complete",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId: initiate.source.id,
            durationMs,
          }),
        },
      );

      setLocalPreviewMap((current) => ({
        ...current,
        [complete.source.id]: localBlobUrl,
      }));
      await loadBootstrap();
      setSelectedSourceId(complete.source.id);
      setStatusMessage(`Upload source created: ${complete.source.title}`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Source creation failed");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleInterpretAndSave() {
    if (!selectedSource) {
      setStatusMessage("Select a source first.");
      return;
    }

    try {
      setIsBusy(true);
      const saveResponse = await readJson<{ likedMomentId: string }>("/api/liked-moments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: selectedSource.id,
          startMs: startSeconds * 1000,
          endMs: endSeconds * 1000,
          selectionMethod,
          rawMemo: memo,
        }),
      });

      await readJson(`/api/liked-moments/${saveResponse.likedMomentId}/interpret`, {
        method: "POST",
      });
      await loadBootstrap();
      setStatusMessage("LikedMoment interpreted and saved.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Interpretation failed");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSearch() {
    try {
      const response = await readJson<{ likedMoments: LikedMoment[] }>(
        `/api/taste-memory/search?query=${encodeURIComponent(searchQuery)}`,
      );
      setSearchResults(response.likedMoments);
      setStatusMessage(
        response.likedMoments.length > 0
          ? `${response.likedMoments.length} moments matched.`
          : "No moments matched the current query.",
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Search failed");
    }
  }

  async function handleGenerate() {
    if (selectedMomentIds.length < 2) {
      setStatusMessage("Select at least 2 LikedMoments for generation.");
      return;
    }

    try {
      setIsBusy(true);
      const response = await readJson<{
        session: GenerationSession;
        review: SafetyReview;
      }>("/api/generation-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedMomentIds,
          generationGoal,
        }),
      });

      setGenerationResult(response.session);
      setSafetyReview(response.review);
      setStatusMessage("Generation context created from persisted Taste Memory.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Generation failed");
    } finally {
      setIsBusy(false);
    }
  }

  async function playGeneratedPreview() {
    if (!generationResult) {
      return;
    }

    const context = audioContextRef.current ?? new AudioContext();
    audioContextRef.current = context;

    if (context.state === "suspended") {
      await context.resume();
    }

    const now = context.currentTime + 0.05;
    const duration = 0.33;

    generationResult.notePattern.forEach((note, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.14, now + index * duration + 0.01);
      gain.gain.linearRampToValueAtTime(0.001, now + index * duration + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + index * duration);
      oscillator.stop(now + index * duration + duration);
    });
  }

  function toggleMoment(momentId: string) {
    setSelectedMomentIds((current) =>
      current.includes(momentId)
        ? current.filter((item) => item !== momentId)
        : [...current, momentId],
    );
  }

  if (!envReady) {
    return (
      <main className="min-h-screen bg-[#efe9de] px-6 py-16">
        <div className="mx-auto max-w-3xl rounded-[32px] border border-[#d3c5ac] bg-[#fffaf1] p-8 shadow-[0_24px_70px_rgba(98,76,39,0.12)]">
          <SectionTitle
            eyebrow="Setup required"
            title="Supabase environment is not configured"
            description="Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and OPENAI_API_KEY before using this phase."
          />
        </div>
      </main>
    );
  }

  if (authState !== "signed_in") {
    return (
      <main className="min-h-screen bg-[radial-gradient(circle_at_top,#f4ead4_0%,#f4ead4_22%,#efe9de_58%,#e7e6dc_100%)] px-6 py-16">
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-[32px] border border-[#d3c5ac] bg-[#fffaf1] p-8 shadow-[0_24px_70px_rgba(98,76,39,0.12)]">
            <SectionTitle
              eyebrow="Momentune"
              title="Taste Memory now runs on Supabase"
              description="Magic Link sign-in gates private upload audio, Taste Memory persistence, pgvector-backed retrieval, and strict interpretation."
            />
            <div className="mt-6 grid gap-3 text-sm leading-6 text-[#4d5b54]">
              <p>• YouTube remains embed + memo + interpretation only.</p>
              <p>• Upload sources gain private storage and real waveform regions.</p>
              <p>• Structured interpretation is validated against a frozen JSON Schema.</p>
            </div>
          </section>
          <section className="rounded-[32px] border border-[#d3c5ac] bg-[#fffaf1] p-8 shadow-[0_24px_70px_rgba(98,76,39,0.12)]">
            <SectionTitle
              eyebrow="Auth"
              title={authState === "checking" ? "Checking session..." : "Sign in with Magic Link"}
              description="Authentication is required because uploads, moments, retrieval, and generation sessions are all scoped by RLS."
            />
            <div className="mt-6 grid gap-4">
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
              />
              <button
                type="button"
                disabled={isBusy || authState === "checking"}
                onClick={() => void handleMagicLink()}
                className="rounded-2xl bg-[#112019] px-4 py-3 text-sm font-semibold text-[#f8f0dc] disabled:opacity-60"
              >
                Send Magic Link
              </button>
              {authMessage ? (
                <p className="rounded-2xl bg-[#f1ead9] px-4 py-3 text-sm text-[#4d5b54]">
                  {authMessage}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,#f4ead4_0%,#f4ead4_20%,#efe9de_58%,#e7e6dc_100%)] text-[#112019]">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8 px-5 py-6 lg:px-8 lg:py-8">
        <section className="overflow-hidden rounded-[32px] border border-[#d3c5ac] bg-[#fffaf1] shadow-[0_24px_70px_rgba(98,76,39,0.12)]">
          <div className="grid gap-6 px-6 py-8 lg:grid-cols-[1.25fr_0.95fr] lg:px-10 lg:py-10">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full border border-[#bca278] px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-[#8e7046]">
                  Working Title: Momentune
                </span>
                <span className="rounded-full bg-[#1d5c4c] px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-white">
                  Supabase + WaveSurfer + OpenAI
                </span>
              </div>
              <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight lg:text-6xl">
                Save, understand, and retrieve your taste before polishing generation.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-[#4d5b54] lg:text-lg">
                This phase replaces mock persistence with private user storage, adds
                upload-only waveform regions, and moves interpretation to a real model with a
                frozen JSON schema.
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-[24px] bg-[#f1ead9] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#8e7046]">
                    Retrieval
                  </p>
                  <p className="mt-2 text-lg font-semibold">Hybrid text + embedding search</p>
                </div>
                <div className="rounded-[24px] bg-[#efe3cf] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#8e7046]">Embedding</p>
                  <p className="mt-2 text-lg font-semibold">text-embedding-3-small / 1536</p>
                </div>
                <div className="rounded-[24px] bg-[#dce7e0] p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#1d5c4c]">Signed in</p>
                  <p className="mt-2 text-lg font-semibold">{bootstrap?.auth.userEmail}</p>
                </div>
              </div>
            </div>
            <div className="grid gap-4 rounded-[28px] border border-[#d5ccb7] bg-[#fbf5e8] p-5">
              <SectionTitle
                eyebrow="Policy lock"
                title="YouTube remains strictly metadata-only"
                description="There is no waveform path for YouTube at all. Uploads and licensed audio are the only sources that can render waveforms or live in private storage."
              />
              <div className="grid gap-3">
                <p className="rounded-[18px] bg-[#112019] px-4 py-3 text-sm text-[#f8f0dc]">
                  {statusMessage}
                </p>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-[#112019]"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[0.95fr_1.15fr_0.9fr]">
          <div className="space-y-6 rounded-[28px] border border-[#d3c5ac] bg-[#fffaf1] p-5 shadow-[0_24px_60px_rgba(98,76,39,0.08)]">
            <SectionTitle
              eyebrow="01 Source intake"
              title="Register the reference safely"
              description="Upload files are private and signed. YouTube stays on the policy-safe path."
            />
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                {(["youtube", "upload", "licensed_sample"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSourceType(type)}
                    className={`rounded-full px-4 py-2 text-sm font-medium ${
                      sourceType === type
                        ? "bg-[#1d5c4c] text-white"
                        : "bg-[#efe3cf] text-[#4d5b54]"
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
              <input
                value={sourceTitle}
                onChange={(event) => setSourceTitle(event.target.value)}
                className="rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
                placeholder="Title"
              />
              <input
                value={sourceArtist}
                onChange={(event) => setSourceArtist(event.target.value)}
                className="rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
                placeholder="Artist / reference label"
              />
              {sourceType === "youtube" ? (
                <input
                  value={youtubeUrl}
                  onChange={(event) => setYoutubeUrl(event.target.value)}
                  className="rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
                  placeholder="YouTube URL"
                />
              ) : (
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(event) => setSelectedUploadFile(event.target.files?.[0] ?? null)}
                  className="rounded-2xl border border-dashed border-[#d3c5ac] bg-white px-4 py-3 outline-none"
                />
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSourceCreate()}
                className="rounded-2xl bg-[#112019] px-4 py-3 text-sm font-semibold text-[#f8f0dc] disabled:opacity-60"
              >
                Register source
              </button>
            </div>

            <div className="rounded-[24px] bg-[#f1ead9] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8e7046]">
                YouTube policy
              </p>
              <ul className="mt-3 grid gap-2 text-sm leading-6 text-[#4d5b54]">
                {bootstrap?.policies.youtubeProhibited.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-6 rounded-[28px] border border-[#d3c5ac] bg-[#fffaf1] p-5 shadow-[0_24px_60px_rgba(98,76,39,0.08)]">
            <SectionTitle
              eyebrow="02 Selector"
              title="Choose the exact moment"
              description="Uploads get waveform regions. YouTube stays on text and slider only."
            />
            <div className="grid gap-4 rounded-[24px] border border-[#d5ccb7] bg-white p-4">
              <div className="flex flex-wrap gap-2">
                {sources.map((source) => (
                  <button
                    key={source.id}
                    type="button"
                    onClick={() => setSelectedSourceId(source.id)}
                    className={`rounded-full px-3 py-2 text-sm ${
                      selectedSourceId === source.id
                        ? "bg-[#1d5c4c] text-white"
                        : "bg-[#efe3cf] text-[#4d5b54]"
                    }`}
                  >
                    {source.type}: {source.title}
                  </button>
                ))}
              </div>

              {selectedSource?.type === "youtube" && youtubeVideoId ? (
                <>
                  <iframe
                    className="aspect-video w-full rounded-[20px] border border-[#d3c5ac]"
                    src={`https://www.youtube.com/embed/${youtubeVideoId}`}
                    title="YouTube reference"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                  <p className="rounded-2xl bg-[#f1ead9] px-4 py-3 text-sm text-[#4d5b54]">
                    YouTube has no waveform-rendering code path. Use time text or sliders only.
                  </p>
                </>
              ) : selectedSource?.type === "upload" || selectedSource?.type === "licensed_sample" ? (
                <>
                  <div
                    ref={waveformContainerRef}
                    className="min-h-[160px] rounded-[20px] border border-[#d3c5ac] bg-[#fbf5e8]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => wavesurferRef.current?.playPause?.()}
                      className="rounded-2xl bg-[#efe3cf] px-4 py-3 text-sm font-semibold text-[#112019]"
                    >
                      {isWaveformReady ? "Play / pause waveform" : "Waveform not ready"}
                    </button>
                    <p className="text-sm text-[#4d5b54]">{waveformStatus}</p>
                  </div>
                </>
              ) : (
                <div className="flex min-h-40 items-center justify-center rounded-[20px] border border-dashed border-[#d3c5ac] bg-[#fbf5e8] px-4 text-sm text-[#4d5b54]">
                  Register a source to preview and select it here.
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex gap-2">
                  <input
                    value={rangeText}
                    onChange={(event) => setRangeText(event.target.value)}
                    className="min-w-0 flex-1 rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
                  />
                  <button
                    type="button"
                    onClick={applyRangeText}
                    className="rounded-2xl bg-[#efe3cf] px-4 py-3 text-sm font-semibold text-[#112019]"
                  >
                    Apply
                  </button>
                </div>
                <div className="flex items-center gap-3 text-sm text-[#4d5b54]">
                  <span>Method: {selectionMethod}</span>
                  <span>
                    {formatTime(startSeconds)} - {formatTime(endSeconds)}
                  </span>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="grid gap-2 text-sm font-medium">
                  Start
                  <input
                    type="range"
                    min={0}
                    max={Math.max(durationSeconds - 1, 1)}
                    value={startSeconds}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      setSelectionMethod("slider");
                      setStartSeconds(Math.min(value, endSeconds - 1));
                    }}
                    disabled={selectedSource?.type !== "youtube"}
                  />
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  End
                  <input
                    type="range"
                    min={1}
                    max={Math.max(durationSeconds, 1)}
                    value={endSeconds}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      setSelectionMethod("slider");
                      setEndSeconds(Math.max(value, startSeconds + 1));
                    }}
                    disabled={selectedSource?.type !== "youtube"}
                  />
                </label>
              </div>

              <textarea
                rows={4}
                value={memo}
                onChange={(event) => setMemo(event.target.value)}
                className="rounded-[22px] border border-[#d3c5ac] bg-[#fffaf1] px-4 py-3 outline-none"
              />

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleInterpretAndSave()}
                className="rounded-2xl bg-[#112019] px-4 py-3 text-sm font-semibold text-[#f8f0dc] disabled:opacity-60"
              >
                Interpret and save
              </button>
            </div>
          </div>

          <div className="space-y-6 rounded-[28px] border border-[#d3c5ac] bg-[#fffaf1] p-5 shadow-[0_24px_60px_rgba(98,76,39,0.08)]">
            <SectionTitle
              eyebrow="03 Taste Memory"
              title="Retrieve what you learned"
              description="Search combines keywords and embeddings, but only across the signed-in user's moments."
            />
            <div className="rounded-[24px] bg-[#fbf5e8] p-4">
              <p className="text-sm font-semibold">{bootstrap?.tasteMemory.profileSummary}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(bootstrap?.tasteMemory.clusterSignatures ?? []).map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-white px-3 py-1 text-sm text-[#4d5b54]"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search e.g. サビ前の上がり方"
                className="min-w-0 flex-1 rounded-2xl border border-[#d3c5ac] bg-white px-4 py-3 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleSearch()}
                className="rounded-2xl bg-[#efe3cf] px-4 py-3 text-sm font-semibold text-[#112019]"
              >
                Search
              </button>
            </div>
            <div className="grid max-h-[640px] gap-3 overflow-y-auto pr-1">
              {searchResults.map((moment) => {
                const selected = selectedMomentIds.includes(moment.id);
                return (
                  <article
                    key={moment.id}
                    className="rounded-[22px] border border-[#d5ccb7] bg-white p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-[#8e7046]">
                          {moment.source?.title ?? "Unknown source"}
                        </p>
                        <h3 className="mt-2 text-base font-semibold">{moment.rawMemo}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleMoment(moment.id)}
                        className={`rounded-full px-3 py-1 text-sm font-medium ${
                          selected
                            ? "bg-[#1d5c4c] text-white"
                            : "bg-[#efe3cf] text-[#4d5b54]"
                        }`}
                      >
                        {selected ? "Selected" : "Use"}
                      </button>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-[#4d5b54]">
                      {moment.aiHypothesisText || "Interpretation pending"}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {[...moment.emotionTags, ...moment.musicTags].map((tag) => (
                        <span
                          key={`${moment.id}-${tag}`}
                          className="rounded-full bg-[#f1ead9] px-3 py-1 text-xs text-[#4d5b54]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="mt-4 text-xs leading-5 text-[#8e7046]">
                      {moment.structuredFeatures?.policy_note ??
                        "Interpretation must be run before structured retrieval."}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-6 rounded-[28px] border border-[#d3c5ac] bg-[#fffaf1] p-5 shadow-[0_24px_60px_rgba(98,76,39,0.08)]">
            <SectionTitle
              eyebrow="04 Interpretation layer"
              title="Strict structured outputs"
              description="Interpretation writes a frozen structured_features_json payload and a 1536-dim embedding."
            />
            {likedMoments[0]?.structuredFeatures ? (
              <div className="grid gap-4 rounded-[24px] border border-[#d5ccb7] bg-white p-4">
                <p className="text-sm leading-6 text-[#4d5b54]">
                  {likedMoments[0].aiHypothesisText}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[18px] bg-[#f1ead9] p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-[#8e7046]">Summary</p>
                    <p className="mt-2 text-sm">{likedMoments[0].structuredFeatures.summary}</p>
                  </div>
                  <div className="rounded-[18px] bg-[#f1ead9] p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-[#8e7046]">
                      Harmonic color
                    </p>
                    <p className="mt-2 text-sm">
                      {likedMoments[0].structuredFeatures.harmonic_color}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[24px] border border-dashed border-[#d3c5ac] bg-[#fbf5e8] p-5 text-sm text-[#4d5b54]">
                Save and interpret a moment to populate the structured output layer.
              </div>
            )}
          </div>

          <div className="space-y-6 rounded-[28px] border border-[#d3c5ac] bg-[#fffaf1] p-5 shadow-[0_24px_60px_rgba(98,76,39,0.08)]">
            <SectionTitle
              eyebrow="05 Lightweight generation"
              title="Generation stays schema-driven"
              description="The generation API now reads persisted liked moments and the frozen generation_context, but quality work stays out of scope."
            />
            <div className="grid gap-3 rounded-[24px] border border-[#d5ccb7] bg-white p-4">
              <textarea
                rows={4}
                value={generationGoal}
                onChange={(event) => setGenerationGoal(event.target.value)}
                className="rounded-[22px] border border-[#d3c5ac] bg-[#fffaf1] px-4 py-3 outline-none"
              />
              <p className="text-sm leading-6 text-[#4d5b54]">
                Selected moments: {selectedMomentIds.length}. Use at least 2 persisted moments.
              </p>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleGenerate()}
                className="rounded-2xl bg-[#112019] px-4 py-3 text-sm font-semibold text-[#f8f0dc] disabled:opacity-60"
              >
                Generate from Taste Memory
              </button>
            </div>
            {generationResult ? (
              <div className="grid gap-4 rounded-[24px] border border-[#d5ccb7] bg-white p-4">
                <p className="text-sm leading-6 text-[#4d5b54]">
                  {generationResult.reflectionExplanation}
                </p>
                <button
                  type="button"
                  onClick={() => void playGeneratedPreview()}
                  className="rounded-2xl bg-[#112019] px-4 py-3 text-sm font-semibold text-[#f8f0dc]"
                >
                  Play generated preview
                </button>
                {safetyReview ? (
                  <div className="rounded-[20px] bg-[#f1ead9] p-4 text-sm text-[#4d5b54]">
                    Risk score: {safetyReview.riskScore.toFixed(2)} / Flags:{" "}
                    {safetyReview.similarityFlags.join(", ")}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  );
}
