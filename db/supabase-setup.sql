-- One-time setup of Brat Olympics inside the shared Supabase project
-- (the "challengr" project — the free plan allows two projects, and both
-- slots were taken). Run as `postgres` in the SQL editor. Already applied to
-- production on 2026-12-08; kept so it can be repeated on a new project.
--
-- Brat gets its own schema and its own login role. The role's search_path is
-- that schema, so every unqualified table name in the app resolves to Brat's
-- tables, and the role holds no grants on `public`, so the app cannot read or
-- write Challengr's tables even by mistake. The schema is not added to the
-- Data API's exposed schemas: the browser never queries it.
--
-- This file is NOT run by db/apply.mjs. It needs a role that can create
-- roles, which brat_app deliberately is not.

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- The password is random and never printed. Set your own afterwards with
--   ALTER ROLE brat_app WITH PASSWORD '...';
-- and put it in DATABASE_URL (docs/STACK.md).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brat_app') THEN
    EXECUTE format('CREATE ROLE brat_app LOGIN NOINHERIT PASSWORD %L',
                   encode(extensions.gen_random_bytes(24), 'hex'));
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS brat AUTHORIZATION brat_app;
GRANT USAGE ON SCHEMA extensions TO brat_app;
ALTER ROLE brat_app SET search_path = brat, extensions;
-- A runaway query should fail rather than hold a pooler connection.
ALTER ROLE brat_app SET statement_timeout = '15s';

-- Lets `postgres` apply db/schema.sql and db/seed.sql as brat_app from the
-- SQL editor (SET ROLE brat_app; SET search_path = brat, extensions; ...),
-- so the tables are owned by the role that uses them.
GRANT brat_app TO postgres;

-- Recordings. Private: nothing in it is readable without the secret key, and
-- only the server holds that — playback goes through /api/media, which
-- applies the reveal rule first. The size cap and MIME list back up what a
-- signed upload URL cannot limit. 25MB = MAX_UPLOAD_BYTES in lib/domain/trim.ts.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('brat-submissions', 'brat-submissions', false, 26214400, ARRAY['image/*', 'video/*'])
ON CONFLICT (id) DO NOTHING;
