-- ════════════════════════════════════════════════════════════════════════════════════════
--  Zamkowa — baza danych w Supabase
-- ════════════════════════════════════════════════════════════════════════════════════════
--
--  JAK TO URUCHOMIĆ (robi się to raz, zajmuje minutę):
--    1. Wejdź na https://supabase.com → swój projekt → w menu po lewej „SQL Editor”.
--    2. Kliknij „New query”, wklej CAŁY ten plik i naciśnij „Run”.
--       Na dole powinno pojawić się „Success. No rows returned”.
--    3. W ustawieniach serwera strony (np. Vercel → Settings → Environment Variables,
--       lokalnie plik .env.local) wpisz dwie zmienne z Supabase → Project Settings → API:
--           SUPABASE_URL                = adres projektu (https://….supabase.co)
--           SUPABASE_SERVICE_ROLE_KEY   = klucz „service_role” / „secret” (NIE „anon”!)
--       Ten klucz jest tajny: nie wklejaj go do kodu, czatu ani maila.
--    4. Żeby przenieść dotychczasowe dane (menu, ustawienia, zamówienia…) z pliku
--       .data/db.json do Supabase, uruchom na komputerze:   npm run db:push
--    5. Uruchom stronę ponownie. Od teraz wszystko zapisuje się w Supabase.
--
--  Plik można uruchamiać wiele razy — niczego nie kasuje i nie nadpisuje danych.
--
--  CO TU JEST:
--    • jedna tabela na każdy rodzaj danych (menu, zamówienia, rezerwacje…): wiersz to
--      identyfikator + cały dokument w kolumnie „data”,
--    • „settings” (ustawienia restauracji, jeden wiersz „main”),
--    • „kv” (drobne dane robocze: przypomnienia, potwierdzenia bota),
--    • „page_views” (anonimowe wejścia na stronę — bez adresów IP),
--    • magazyn plików „media” na zdjęcia dań i obsługi.
--
--  BEZPIECZEŃSTWO: na każdej tabeli włączone jest Row Level Security i nie ma ŻADNEJ
--  publicznej reguły dostępu. Przeglądarka gościa nigdy nie rozmawia z bazą — robi to
--  wyłącznie serwer strony kluczem service_role. Publiczne są tylko zdjęcia w „media”.
-- ════════════════════════════════════════════════════════════════════════════════════════

-- ───────────────────────── collections (src/lib/types.ts → collectionNames) ─────────────────────────
-- Table name = tableOf(collection) in src/lib/db.ts (camelCase → snake_case).
-- created_at carries the document's own timestamp (createdAt / at), so `since` filters work.

do $$
declare
  t text;
begin
  foreach t in array array[
    'categories', 'items', 'tables', 'reservations', 'orders', 'drivers', 'reviews',
    'staff', 'tip_cards', 'tips', 'payouts', 'mails', 'pos_events'
  ]
  loop
    execute format(
      'create table if not exists public.%I (
         id         text        primary key,
         data       jsonb       not null,
         created_at timestamptz not null default now(),
         updated_at timestamptz not null default now()
       )', t);
    execute format('create index if not exists %I on public.%I (created_at)', t || '_created_at_idx', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;

-- ───────────────────────── settings (one row, id = 'main') ─────────────────────────

create table if not exists public.settings (
  id         text        primary key,
  data       jsonb       not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;

-- ───────────────────────── key/value store (lib/db.ts → kv) ─────────────────────────

create table if not exists public.kv (
  id         text        primary key,
  data       jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- prefix look-ups: id=like.rem:* and id=lt.day:2026-10-01
create index if not exists kv_id_prefix_idx on public.kv (id text_pattern_ops);
alter table public.kv enable row level security;

-- ───────────────────────── anonymous page views (lib/db.ts → analytics) ─────────────────────────
-- One row per view. `visitor` is a hash that changes every day; no IP address is stored anywhere.

create table if not exists public.page_views (
  id       bigint      generated always as identity primary key,
  at       timestamptz not null default now(),
  path     text        not null,
  locale   text        not null default 'pl',
  country  text,
  device   text        not null default 'desktop',
  referrer text,
  visitor  text        not null
);
create index if not exists page_views_at_idx on public.page_views (at);
alter table public.page_views enable row level security;

-- ───────────────────────── updated_at follows every change of settings / kv ─────────────────────────
-- (collections get updated_at from the app on every write)

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists settings_touch on public.settings;
create trigger settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();

drop trigger if exists kv_touch on public.kv;
create trigger kv_touch before update on public.kv
  for each row execute function public.touch_updated_at();

-- ───────────────────────── no public access ─────────────────────────
-- RLS is on and there are no policies, so the anon / authenticated keys see nothing.
-- The table privileges are taken away as well: a policy added by mistake later still opens nothing.

do $$
declare
  t text;
  r text;
begin
  foreach r in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = r) then
      foreach t in array array[
        'categories', 'items', 'tables', 'reservations', 'orders', 'drivers', 'reviews',
        'staff', 'tip_cards', 'tips', 'payouts', 'mails', 'pos_events',
        'settings', 'kv', 'page_views'
      ]
      loop
        execute format('revoke all on table public.%I from %I', t, r);
      end loop;
    end if;
  end loop;
end
$$;

-- ───────────────────────── storage bucket for uploads (lib/db.ts → storeUpload) ─────────────────────────
-- Public read (photos are shown on the site); only the server (service_role) can write.

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update set public = true;
