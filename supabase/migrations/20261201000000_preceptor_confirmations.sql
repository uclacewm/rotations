-- ============================================================
--  Preceptor "my availability is still correct" stamps.
--  Additive only: one new table. The preceptor page has no sign-in,
--  so (like `overrides`) anyone with the link can write a stamp.
--  The planner shows the newest of this and the preceptor's last
--  availability edit as "checked N days ago".
-- ============================================================

create table if not exists public.rot_preceptor_confirmations (
  name         text primary key check (char_length(name) between 1 and 200),
  confirmed_at bigint not null  -- ms since epoch, same unit as overrides.updated_at
);
alter table public.rot_preceptor_confirmations enable row level security;

drop policy if exists rot_confirm_read on public.rot_preceptor_confirmations;
create policy rot_confirm_read on public.rot_preceptor_confirmations
  for select to anon, authenticated using (true);

drop policy if exists rot_confirm_insert on public.rot_preceptor_confirmations;
create policy rot_confirm_insert on public.rot_preceptor_confirmations
  for insert to anon, authenticated with check (true);

drop policy if exists rot_confirm_update on public.rot_preceptor_confirmations;
create policy rot_confirm_update on public.rot_preceptor_confirmations
  for update to anon, authenticated using (true) with check (true);

grant select, insert, update on public.rot_preceptor_confirmations to anon, authenticated;
revoke truncate, trigger, references on public.rot_preceptor_confirmations from anon, authenticated;
