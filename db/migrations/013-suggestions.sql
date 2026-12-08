-- Player-suggested challenges (2026-12-08). Same as the block in schema.sql.
CREATE TABLE IF NOT EXISTS suggestions (
  id           SERIAL PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  description  TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 300),
  tier         TEXT NOT NULL CHECK (tier IN ('easy', 'hard', 'unhinged')),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  objective_id INTEGER REFERENCES objectives(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS suggestions_status_idx ON suggestions (status);
