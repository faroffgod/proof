create extension if not exists pgcrypto;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  details text not null default '',
  category text not null default 'personal' check (category in ('coding','dsa','studies','projects','fitness','personal_development','personal')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  starts_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  due_time time,
  reminder_at time,
  recurrence jsonb not null default '{"frequency":"once"}'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.task_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null,
  scheduled_for date not null,
  title_snapshot text not null,
  details_snapshot text not null default '',
  category_snapshot text not null check (category_snapshot in ('coding','dsa','studies','projects','fitness','personal_development','personal')),
  priority_snapshot text not null check (priority_snapshot in ('low','normal','high')),
  due_time_snapshot time,
  status text not null default 'pending' check (status in ('pending','completed','missed','cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (task_id, user_id) references public.tasks(id, user_id) on delete cascade,
  unique (task_id, scheduled_for),
  unique (id, user_id)
);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  occurrence_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  file_size bigint not null check (file_size > 0 and file_size <= 20971520),
  description text not null default '' check (char_length(description) <= 2000),
  created_at timestamptz not null default now(),
  foreign key (occurrence_id, user_id) references public.task_occurrences(id, user_id) on delete cascade
);

create table public.daily_reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reflection_date date not null,
  planned_summary text not null default '' check (char_length(planned_summary) <= 3000),
  reflection text not null default '' check (char_length(reflection) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, reflection_date)
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 2048),
  p256dh text not null,
  auth_secret text not null,
  device_label text not null default 'Browser',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  task_reminders boolean not null default true,
  morning_summary boolean not null default false,
  evening_summary boolean not null default false,
  morning_time time not null default '08:00',
  evening_time time not null default '20:00',
  updated_at timestamptz not null default now()
);

create index task_occurrences_user_date_idx on public.task_occurrences(user_id, scheduled_for desc);
create index tasks_user_active_idx on public.tasks(user_id) where archived_at is null;
create index evidence_user_created_idx on public.evidence(user_id, created_at desc);

alter table public.tasks enable row level security;
alter table public.task_occurrences enable row level security;
alter table public.evidence enable row level security;
alter table public.daily_reflections enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_preferences enable row level security;

create policy "Users manage their tasks" on public.tasks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage their occurrences" on public.task_occurrences for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage their evidence records" on public.evidence for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage their reflections" on public.daily_reflections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage their push subscriptions" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage their notification preferences" on public.notification_preferences for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.require_evidence_for_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed'
     and not exists (select 1 from public.evidence e where e.occurrence_id = new.id and e.user_id = new.user_id) then
    raise exception 'At least one evidence file is required to complete a task.' using errcode = '23514';
  end if;
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at = now();
  elsif new.status <> 'completed' then
    new.completed_at = null;
  end if;
  return new;
end;
$$;

create trigger task_occurrence_evidence_required
before update of status on public.task_occurrences
for each row execute function public.require_evidence_for_completion();

create or replace function public.complete_occurrence_with_evidence(
  p_occurrence_id uuid,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_file_size bigint,
  p_description text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_evidence_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode = '28000'; end if;
  if p_storage_path not like v_user_id::text || '/%' then raise exception 'Evidence path does not belong to this user.' using errcode = '42501'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'proof-evidence' and o.name = p_storage_path and o.owner_id = v_user_id::text) then
    raise exception 'Uploaded evidence file was not found.' using errcode = '23503';
  end if;
  if not exists (select 1 from public.task_occurrences t where t.id = p_occurrence_id and t.user_id = v_user_id and t.status = 'pending' for update) then
    raise exception 'Task occurrence is unavailable.' using errcode = '42501';
  end if;

  insert into public.evidence(user_id, occurrence_id, storage_path, file_name, mime_type, file_size, description)
  values (v_user_id, p_occurrence_id, p_storage_path, p_file_name, p_mime_type, p_file_size, coalesce(p_description, ''))
  returning id into v_evidence_id;

  update public.task_occurrences set status = 'completed', completed_at = now()
  where id = p_occurrence_id and user_id = v_user_id;
  return v_evidence_id;
end;
$$;

revoke all on function public.complete_occurrence_with_evidence(uuid, text, text, text, bigint, text) from public, anon;
grant execute on function public.complete_occurrence_with_evidence(uuid, text, text, text, bigint, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proof-evidence', 'proof-evidence', false, 20971520, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Users upload evidence to their own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'proof-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users view their own evidence files" on storage.objects for select to authenticated
  using (bucket_id = 'proof-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own evidence files" on storage.objects for delete to authenticated
  using (bucket_id = 'proof-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.validate_evidence_storage_object()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.storage_path not like new.user_id::text || '/%' or not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'proof-evidence' and o.name = new.storage_path and o.owner_id = new.user_id::text
  ) then
    raise exception 'Evidence must reference a file uploaded by this user.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger evidence_storage_object_required
before insert or update of storage_path, user_id on public.evidence
for each row execute function public.validate_evidence_storage_object();

revoke all on function public.validate_evidence_storage_object() from public, anon, authenticated;

grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.task_occurrences to authenticated;
grant select, insert, update, delete on public.evidence to authenticated;
grant select, insert, update, delete on public.daily_reflections to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
