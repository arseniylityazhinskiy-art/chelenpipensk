-- НАШИ ЛЮДИ: initial database schema
-- Apply in Supabase SQL Editor only after creating a project.

create extension if not exists pgcrypto;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  telegram_id bigint unique not null,
  username text,
  display_name text not null,
  avatar_url text,
  role text not null default 'player' check (role in ('player','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.abilities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary')),
  ability_type text not null,
  is_active boolean not null default true
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.players(id) on delete cascade,
  character_id uuid not null references public.characters(id),
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary')),
  attack smallint not null check (attack between 1 and 10),
  defense smallint not null check (defense between 1 and 10),
  speed smallint not null check (speed between 1 and 10),
  cunning smallint not null check (cunning between 1 and 10),
  ability_id uuid references public.abilities(id),
  custom_name text not null,
  upgrade_count smallint not null default 0 check (upgrade_count between 0 and 2),
  created_at timestamptz not null default now()
);

create table if not exists public.player_wallets (
  player_id uuid primary key references public.players(id) on delete cascade,
  tokens integer not null default 100 check (tokens >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_events (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references public.players(id),
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists cards_owner_idx on public.cards(owner_id);
create index if not exists cards_character_idx on public.cards(character_id);
create index if not exists events_created_idx on public.game_events(created_at desc);

-- Seed the initial 16 character names. Safe to re-run without duplicates by name.
insert into public.characters (name) values
 ('Мишка Соколов'), ('Серега Фео'), ('Арсений Литяжинский'), ('Ваня Дыба'),
 ('Глеб'), ('Анатолий Александрович'), ('Данила Полушин'), ('Антон Ами'),
 ('Тимур'), ('Богадов'), ('Серега Ильюхин'), ('Толян Брагин'),
 ('Максим Сапожников'), ('Павел Ильин'), ('Виталий'), ('Никита Юдаев')
on conflict do nothing;

-- IMPORTANT: Before enabling client access, add Row Level Security policies.
-- Telegram initData must be validated on the server. Never trust initDataUnsafe
-- or expose TELEGRAM_BOT_TOKEN / Supabase service-role keys to the browser.
