-- NT QUIZ: Telegram Mini App users
-- Run this once in Supabase SQL Editor.
-- The table is only accessed by the server-side Edge Function using the service role key.
create table if not exists public.telegram_users (
  telegram_id bigint primary key check (telegram_id > 0),
  first_name text not null,
  last_name text,
  username text,
  language_code text,
  is_premium boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.telegram_users enable row level security;

revoke all on table public.telegram_users from anon, authenticated;
grant all on table public.telegram_users to service_role;
