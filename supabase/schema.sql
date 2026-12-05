-- Mind 云端同步建表脚本（在 Supabase 控制台 -> SQL Editor 中运行一次即可）

create table if not exists public.mind_workspaces (
  sync_key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.mind_note_bodies (
  sync_key text not null,
  note_id text not null,
  content_html text not null default '',
  updated_at timestamptz not null default now(),
  primary key (sync_key, note_id)
);

-- 允许使用项目 Anon Key 访问这两张表（请使用高强度的个人 sync_key 作为隔离口令）
alter table public.mind_workspaces enable row level security;
alter table public.mind_note_bodies enable row level security;

grant all on table public.mind_workspaces to anon, authenticated;
grant all on table public.mind_note_bodies to anon, authenticated;

drop policy if exists "allow_all_mind_workspaces" on public.mind_workspaces;
create policy "allow_all_mind_workspaces" on public.mind_workspaces for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_mind_note_bodies" on public.mind_note_bodies;
create policy "allow_all_mind_note_bodies" on public.mind_note_bodies for all to anon, authenticated using (true) with check (true);
