-- Photobooth by Andra — Supabase PostgreSQL & Storage Schema
-- Run this in your Supabase SQL Editor to enable cloud persistence & QR sharing.

create extension if not exists "pgcrypto";

-- 1. Events
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  event_date date,
  location text default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  branding_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Templates
create table if not exists public.templates (
  id text primary key,
  name text not null,
  description text default '',
  category text not null,
  preview_url text,
  layout_config jsonb not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Photo Sessions
create table if not exists public.photo_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete set null,
  template_id text references public.templates(id) on delete set null,
  sharing_token text unique not null,
  status text not null default 'completed',
  created_at timestamptz not null default now()
);

-- 4. Photos
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.photo_sessions(id) on delete cascade,
  storage_path text not null,
  file_type text not null default 'image/png',
  created_at timestamptz not null default now()
);

-- Row Level Security (RLS)
alter table public.events enable row level security;
alter table public.templates enable row level security;
alter table public.photo_sessions enable row level security;
alter table public.photos enable row level security;

-- Public read access for active events, templates, and shared sessions
create policy "Public can read active events"
  on public.events for select
  using (status = 'active' or auth.role() = 'authenticated');

create policy "Public can read active templates"
  on public.templates for select
  using (is_active = true or auth.role() = 'authenticated');

create policy "Guests can create photo sessions"
  on public.photo_sessions for insert
  with check (true);

create policy "Public can read shared photo sessions by token"
  on public.photo_sessions for select
  using (true);

create policy "Guests can insert photos"
  on public.photos for insert
  with check (true);

create policy "Public can read shared photos"
  on public.photos for select
  using (true);

-- Authenticated Admins have full management access
create policy "Admins manage events"
  on public.events for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Admins manage templates"
  on public.templates for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

create policy "Admins manage sessions"
  on public.photo_sessions for delete
  using (auth.role() = 'authenticated');

-- Storage bucket for photobooth outputs
insert into storage.buckets (id, name, public)
values ('photobooth-photos', 'photobooth-photos', true)
on conflict (id) do nothing;

create policy "Public read photobooth photos"
  on storage.objects for select
  using (bucket_id = 'photobooth-photos');

create policy "Guests can upload photobooth photos"
  on storage.objects for insert
  with check (bucket_id = 'photobooth-photos');
