-- ============================================================
--  Table grants. This project does not grant new tables to the API
--  roles automatically, so without these the planner can't read or
--  write anything. Row Level Security still decides which rows.
-- ============================================================

-- Planner document store: anon can only ever see is_public rows (RLS);
-- coordinators read/write everything (RLS via rot_is_coordinator()).
grant select on public.rot_docs to anon;
grant select, insert, update, delete on public.rot_docs to authenticated;
revoke truncate, trigger, references on public.rot_docs from anon, authenticated;

-- Coordinator list: signed-in users may only see their own row (RLS).
grant select on public.rot_coordinators to authenticated;
revoke truncate, trigger, references on public.rot_coordinators from anon, authenticated;

-- Availability overrides were readable/writable only when signed out.
-- A signed-in coordinator (planner grid, or the preceptor page in the same
-- browser) needs the same access. Existing policies already allow it.
grant select, insert, update on public.overrides to authenticated;

-- Note: anon keeps EXECUTE on rot_is_coordinator(): rot_docs' read policy calls it
-- for every visitor (it returns false for anyone not on the list).
