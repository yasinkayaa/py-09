-- PY-09: Çekirdek Operasyonu — Supabase PostgreSQL Şeması
-- Bu SQL betiğini Supabase Dashboard > SQL Editor içinde çalıştırın.

create extension if not exists "pgcrypto";

-- 1. Oyuncu Profilleri
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  username text not null,
  best_score integer not null default 0,
  levels_completed integer not null default 0,
  tasks_solved integer not null default 0,
  drones_defeated integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Oyun Skorları (Liderlik Tablosu)
create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  username text not null,
  score integer not null default 0,
  levels_completed integer not null default 0,
  tasks_solved integer not null default 0,
  drones_defeated integer not null default 0,
  accuracy integer not null default 0,
  play_time_sec integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_game_scores_score on public.game_scores (score desc);
create index if not exists idx_game_scores_user on public.game_scores (user_id);

-- 3. Başarı Rozetleri
create table if not exists public.user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id text not null,
  unlocked_at timestamptz not null default now(),
  unique(user_id, badge_id)
);

create index if not exists idx_user_badges_user on public.user_badges (user_id);

-- Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.game_scores enable row level security;
alter table public.user_badges enable row level security;

-- Herkes liderlik tablosunu ve profilleri okuyabilir
create policy "Profiller herkese okunabilir"
  on public.profiles for select using (true);

create policy "Kullanıcı kendi profilini oluşturabilir"
  on public.profiles for insert with check (auth.uid() = id);

create policy "Kullanıcı kendi profilini güncelleyebilir"
  on public.profiles for update using (auth.uid() = id);

create policy "Skorlar herkese okunabilir"
  on public.game_scores for select using (true);

create policy "Kullanıcı kendi skorunu kaydedebilir"
  on public.game_scores for insert with check (auth.uid() = user_id);

create policy "Rozetler herkese okunabilir"
  on public.user_badges for select using (true);

create policy "Kullanıcı kendi rozetini ekleyebilir"
  on public.user_badges for insert with check (auth.uid() = user_id);
