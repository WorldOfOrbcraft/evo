-- Documents the hosted site reads at runtime through api/evo.js.
-- Idempotent; applied by load-application-data.mjs.
CREATE SCHEMA IF NOT EXISTS evo_site;
CREATE TABLE IF NOT EXISTS evo_site.application_document (
  path text PRIMARY KEY CHECK (path ~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*\.json$' AND path !~ '\.\.'),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  source_bytes integer NOT NULL CHECK (source_bytes > 0),
  body_gzip bytea NOT NULL,
  origin text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
