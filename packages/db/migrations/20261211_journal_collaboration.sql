BEGIN;

CREATE TABLE IF NOT EXISTS journal_collaboration (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  date date NOT NULL,
  document_id uuid REFERENCES document(id) ON DELETE CASCADE,
  state text NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  agent_revision integer NOT NULL DEFAULT 0,
  structure_revision integer NOT NULL DEFAULT 0,
  source_updated_at timestamptz,
  CONSTRAINT journal_collaboration_user_id_date_unique UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS journal_collaboration_commit (
  session_id uuid NOT NULL REFERENCES journal_collaboration(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  revision integer NOT NULL,
  agent_blocks uuid[],
  previous_state text,
  PRIMARY KEY (session_id, id)
);

CREATE INDEX IF NOT EXISTS journal_collaboration_commit_session_id_revision_index
  ON journal_collaboration_commit (session_id, revision);

ALTER TABLE journal_collaboration ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_collaboration_commit ENABLE ROW LEVEL SECURITY;

COMMIT;
