-- Run this file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user','admin')),
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.files(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and banned=false); $$;

create or replace function public.is_not_banned()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and banned=false); $$;

alter table public.profiles enable row level security;
alter table public.files enable row level security;
alter table public.reports enable row level security;
alter table public.audit_logs enable row level security;

create policy "profile self or admin read" on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
create policy "profile self update limited" on public.profiles for update to authenticated using (id=auth.uid() or public.is_admin()) with check (id=auth.uid() or public.is_admin());
create policy "user profile insert" on public.profiles for insert to authenticated with check (id=auth.uid() and role='user' and banned=false);

create policy "owners and admins read files" on public.files for select to authenticated using (owner_id=auth.uid() or public.is_admin());
create policy "not banned users insert own pending files" on public.files for insert to authenticated with check (owner_id=auth.uid() and status='pending' and public.is_not_banned());
create policy "admins moderate files" on public.files for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "owner or admin delete file rows" on public.files for delete to authenticated using (owner_id=auth.uid() or public.is_admin());

create policy "signed-in users report files" on public.reports for insert to authenticated with check (reporter_id=auth.uid() and public.is_not_banned());
create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
create policy "admins delete reports" on public.reports for delete to authenticated using (public.is_admin());
create policy "admins read audit" on public.audit_logs for select to authenticated using (public.is_admin());

-- Create profile automatically after signup.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$ begin insert into public.profiles(id) values(new.id); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Private bucket: do not make this bucket public.
insert into storage.buckets(id,name,public,file_size_limit)
values('private-files','private-files',false,52428800)
on conflict(id) do update set public=false, file_size_limit=52428800;

create policy "users upload into own folder" on storage.objects for insert to authenticated
with check (bucket_id='private-files' and (storage.foldername(name))[1]=auth.uid()::text and public.is_not_banned());
create policy "owners/admins read objects" on storage.objects for select to authenticated
using (bucket_id='private-files' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));
create policy "owners/admins remove objects" on storage.objects for delete to authenticated
using (bucket_id='private-files' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- IMPORTANT: promote the first trusted administrator manually after signup:
-- update public.profiles set role='admin' where id='AUTH_USER_UUID';
