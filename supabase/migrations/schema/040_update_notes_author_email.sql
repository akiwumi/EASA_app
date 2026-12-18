-- 006_user_profiles.sql creates update_notes without author_email, so the
-- later `create table if not exists` in 013_update_notes.sql never adds it.
-- The notes API selects and inserts author_email, so add it where missing.
alter table public.update_notes add column if not exists author_email text;
