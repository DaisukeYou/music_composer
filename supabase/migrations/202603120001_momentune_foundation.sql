create extension if not exists pgcrypto;
create extension if not exists vector;

insert into storage.buckets (id, name, public)
values ('upload-audio', 'upload-audio', false)
on conflict (id) do nothing;

create table if not exists public.source_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('upload', 'youtube', 'licensed_sample')),
  title text not null,
  artist text not null default '',
  duration_ms integer not null default 0,
  rights_tier text not null check (rights_tier in ('user_owned', 'youtube_embed_only', 'licensed')),
  analysis_policy text not null check (analysis_policy in ('light', 'full')),
  storage_policy text not null check (storage_policy in ('no_audio_persistence', 'owned_audio_storage', 'licensed_audio_storage')),
  playback_ref text not null,
  storage_object_path text,
  upload_status text not null default 'ready' check (upload_status in ('pending', 'ready')),
  created_at timestamptz not null default now()
);

create table if not exists public.moment_selections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null references public.source_items(id) on delete cascade,
  start_ms integer not null,
  end_ms integer not null,
  selection_method text not null check (selection_method in ('text', 'slider', 'waveform_region')),
  captured_at timestamptz not null default now()
);

create table if not exists public.liked_moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null references public.source_items(id) on delete cascade,
  selection_id uuid not null references public.moment_selections(id) on delete cascade,
  raw_memo text not null,
  ai_hypothesis_text text not null default '',
  structured_features_json jsonb,
  emotion_tags text[] not null default '{}',
  music_tags text[] not null default '{}',
  confidence double precision not null default 0,
  privacy text not null default 'private' check (privacy in ('private')),
  embedding vector(1536),
  search_document tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(raw_memo, '') || ' ' || coalesce(ai_hypothesis_text, '') || ' ' || array_to_string(emotion_tags, ' ') || ' ' || array_to_string(music_tags, ' ')
    )
  ) stored,
  created_at timestamptz not null default now()
);

create table if not exists public.taste_memory_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile_summary text not null,
  cluster_signatures text[] not null default '{}',
  embedding_profile vector(1536),
  retrieval_index_state text not null default 'pending' check (retrieval_index_state in ('pending', 'mock_ready', 'ready')),
  last_refreshed_at timestamptz not null default now()
);

create table if not exists public.generation_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  selected_moment_ids uuid[] not null default '{}',
  generation_goal text not null,
  constraints text[] not null default '{}',
  status text not null default 'ready',
  output_audio_url text,
  reflection_explanation text not null,
  generation_context jsonb not null,
  note_pattern integer[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.safety_reviews (
  id uuid primary key default gen_random_uuid(),
  generation_session_id uuid not null references public.generation_sessions(id) on delete cascade,
  risk_score double precision not null,
  similarity_flags text[] not null default '{}',
  style_imitation_flag boolean not null default false,
  manual_review_status text not null check (manual_review_status in ('not_needed', 'review_required')),
  created_at timestamptz not null default now()
);

create index if not exists source_items_user_created_idx on public.source_items(user_id, created_at desc);
create index if not exists selections_user_captured_idx on public.moment_selections(user_id, captured_at desc);
create index if not exists liked_moments_user_created_idx on public.liked_moments(user_id, created_at desc);
create index if not exists liked_moments_search_idx on public.liked_moments using gin(search_document);
create index if not exists liked_moments_embedding_idx on public.liked_moments using ivfflat (embedding vector_cosine_ops) with (lists = 100);

alter table public.source_items enable row level security;
alter table public.moment_selections enable row level security;
alter table public.liked_moments enable row level security;
alter table public.taste_memory_profiles enable row level security;
alter table public.generation_sessions enable row level security;
alter table public.safety_reviews enable row level security;

create policy "source_items_owner_access" on public.source_items
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "moment_selections_owner_access" on public.moment_selections
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "liked_moments_owner_access" on public.liked_moments
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "taste_memory_owner_access" on public.taste_memory_profiles
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "generation_sessions_owner_access" on public.generation_sessions
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "safety_reviews_owner_access" on public.safety_reviews
for select using (
  exists (
    select 1
    from public.generation_sessions gs
    where gs.id = generation_session_id
      and gs.user_id = auth.uid()
  )
);

create policy "upload_audio_objects_owner_read" on storage.objects
for select to authenticated
using (
  bucket_id = 'upload-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "upload_audio_objects_owner_insert" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'upload-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "upload_audio_objects_owner_update" on storage.objects
for update to authenticated
using (
  bucket_id = 'upload-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'upload-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "upload_audio_objects_owner_delete" on storage.objects
for delete to authenticated
using (
  bucket_id = 'upload-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);
