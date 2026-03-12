# Momentune Prototype

Desktop-first / mobile-supported MVP prototype for a `Taste-to-Composition OS`.

## What is implemented

- Supabase-backed persistence with `Auth`, `Postgres`, `pgvector`, `Storage`, and `RLS`
- Magic Link auth gate before private Taste Memory data loads
- Upload-only waveform selection using `WaveSurfer + Regions`
- Strict `structured_features_json` and `generation_context` schema boundaries
- OpenAI-powered interpretation with `text-embedding-3-small` embeddings fixed to `1536`
- YouTube kept strictly on the policy-safe path: embed, time memo, note, interpretation, no waveform, no audio persistence

## Environment

Copy `.env.example` into `.env.local` and provide:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
```

## Database setup

Run the SQL migration in [supabase/migrations/202603120001_momentune_foundation.sql](./supabase/migrations/202603120001_momentune_foundation.sql).

This creates:

- `source_items`
- `moment_selections`
- `liked_moments`
- `taste_memory_profiles`
- `generation_sessions`
- `safety_reviews`
- private `upload-audio` bucket with owner-scoped Storage policies

## Run locally

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Key files

- [src/components/momentune-studio.tsx](./src/components/momentune-studio.tsx)
- [src/lib/repository.ts](./src/lib/repository.ts)
- [src/lib/interpretation.ts](./src/lib/interpretation.ts)
- [src/lib/schemas.ts](./src/lib/schemas.ts)
- [supabase/migrations/202603120001_momentune_foundation.sql](./supabase/migrations/202603120001_momentune_foundation.sql)

## API boundaries

- `GET /api/bootstrap`
- `POST /api/source-items/upload/initiate`
- `POST /api/source-items/upload/complete`
- `POST /api/source-items/youtube`
- `POST /api/liked-moments`
- `POST /api/liked-moments/:id/interpret`
- `GET /api/taste-memory/search`
- `POST /api/generation-sessions`

## Current limitations

- Full end-to-end runtime needs real Supabase and OpenAI credentials.
- Generation is intentionally lightweight and still not the focus of this phase.
- Retrieval is hybrid in application logic and uses persisted embeddings, but it is not yet tuned for large datasets.
