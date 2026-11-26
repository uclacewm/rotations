-- ============================================================
--  CEWM Rotations: shared data for index.html + planner.html
--  Additive only: creates new rot_* objects and adds two extra
--  policies on `notes`. Existing tables (overrides, notes) and
--  their policies are left as they are.
-- ============================================================

-- Who counts as a rotation coordinator (matched on the signed-in email)
create table if not exists public.rot_coordinators (
  email text primary key check (email = lower(email))
);
alter table public.rot_coordinators enable row level security;
drop policy if exists "rot see own coordinator row" on public.rot_coordinators;
create policy "rot see own coordinator row" on public.rot_coordinators
  for select to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

create or replace function public.rot_is_coordinator()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.rot_coordinators
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.rot_is_coordinator() from public;
grant execute on function public.rot_is_coordinator() to anon, authenticated;

insert into public.rot_coordinators (email) values ('yling@mednet.ucla.edu')
on conflict do nothing;

-- Document store for the planner (rotators, approved schedules, task state,
-- faculty leave, private seed data …). Coordinators only, except rows
-- marked is_public (e.g. the coordinator-added provider list).
create table if not exists public.rot_docs (
  collection text not null check (char_length(collection) between 1 and 64),
  id         text not null check (char_length(id) between 1 and 200),
  data       jsonb not null default '{}'::jsonb,
  is_public  boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (collection, id)
);
alter table public.rot_docs enable row level security;

drop policy if exists rot_docs_read on public.rot_docs;
create policy rot_docs_read on public.rot_docs
  for select to anon, authenticated
  using (is_public or (select public.rot_is_coordinator()));

drop policy if exists rot_docs_insert on public.rot_docs;
create policy rot_docs_insert on public.rot_docs
  for insert to authenticated
  with check ((select public.rot_is_coordinator()));

drop policy if exists rot_docs_update on public.rot_docs;
create policy rot_docs_update on public.rot_docs
  for update to authenticated
  using ((select public.rot_is_coordinator()))
  with check ((select public.rot_is_coordinator()));

drop policy if exists rot_docs_delete on public.rot_docs;
create policy rot_docs_delete on public.rot_docs
  for delete to authenticated
  using ((select public.rot_is_coordinator()));

create or replace function public.rot_docs_stamp()
returns trigger language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end;
$$;
drop trigger if exists rot_docs_stamp on public.rot_docs;
create trigger rot_docs_stamp before insert or update on public.rot_docs
  for each row execute function public.rot_docs_stamp();

-- Live updates between coordinators (planner listens for changes)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
  and not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rot_docs'
  ) then
    alter publication supabase_realtime add table public.rot_docs;
  end if;
end $$;

-- Let rotation coordinators read/clear preceptor notes too
-- (adds to the existing oci_is_admin() policies; does not replace them)
drop policy if exists "rot planner coordinators read notes" on public.notes;
create policy "rot planner coordinators read notes" on public.notes
  for select to authenticated using ((select public.rot_is_coordinator()));
drop policy if exists "rot planner coordinators delete notes" on public.notes;
create policy "rot planner coordinators delete notes" on public.notes
  for delete to authenticated using ((select public.rot_is_coordinator()));
