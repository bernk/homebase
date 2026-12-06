-- Rental Saver — Supabase schema
-- Run this in the Supabase SQL editor (or `supabase db push`).

create extension if not exists "pgcrypto";

create table if not exists public.listings (
  id          uuid primary key default gen_random_uuid(),
  source      text not null,                         -- 'craigslist', 'facebook', ...
  source_id   text,                                  -- site's own listing id, for dedupe
  url         text not null,
  title       text,
  price       numeric,
  currency    text not null default 'USD',
  location    text,
  beds        numeric,
  baths       numeric,
  sqft        integer,
  image_url   text,
  description text,
  status      text not null default 'new',           -- new | interested | toured | passed
  notes       text,
  saved_by    uuid references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- One row per listing per site, so re-saving the same place upserts instead of
-- duplicating. This MUST be a non-partial unique index: the extension upserts
-- with ON CONFLICT (source, source_id), and Postgres can't infer a partial index
-- as the conflict target. Listings without a source_id are still saved as
-- separate rows, since NULLs never collide in a unique index.
create unique index if not exists listings_source_source_id_key
  on public.listings (source, source_id);

-- keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists listings_touch_updated_at on public.listings;
create trigger listings_touch_updated_at
  before update on public.listings
  for each row execute function public.touch_updated_at();

-- Row Level Security. It's just the two of you sharing one board, so any
-- signed-in user may read and write everything. (Tighten later if needed.)
alter table public.listings enable row level security;

drop policy if exists "authenticated can read"   on public.listings;
drop policy if exists "authenticated can write"  on public.listings;

create policy "authenticated can read"
  on public.listings for select
  to authenticated using (true);

create policy "authenticated can write"
  on public.listings for all
  to authenticated using (true) with check (true);
