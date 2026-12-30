-- Families, friends, follows, blocking and private chat. The base tables are in 004.

-- A closed family gives its name back.
ALTER TABLE families DROP CONSTRAINT families_name_key;
CREATE UNIQUE INDEX families_name_open ON families (name) WHERE status <> 'closed';
CREATE INDEX families_name_trgm ON families USING gin ((name::text) gin_trgm_ops);
ALTER TABLE families
  -- open: anyone joins at once. request: the owner or an elder accepts. invite: only invited people.
  ADD COLUMN join_mode text NOT NULL DEFAULT 'request' CHECK (join_mode IN ('open','request','invite')),
  ADD COLUMN status_reason text,
  ADD CONSTRAINT families_notice_length CHECK (char_length(notice) <= 500);
-- The newest family message this member has seen.
ALTER TABLE family_members ADD COLUMN read_message_id bigint NOT NULL DEFAULT 0;

-- Somebody asking to join, or invited to.
CREATE TABLE family_requests (
  family_id uuid NOT NULL REFERENCES families ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('request','invite')),
  invited_by uuid REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, user_id),
  CHECK ((kind = 'invite') = (invited_by IS NOT NULL))
);
CREATE INDEX family_requests_user_idx ON family_requests (user_id);

-- What happened in a family and who did it: a person, an administrator, or (both empty) the system.
CREATE TABLE family_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id uuid NOT NULL REFERENCES families,
  action text NOT NULL,
  actor_id uuid REFERENCES users,
  admin_id uuid REFERENCES admin_accounts,
  user_id uuid REFERENCES users,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(actor_id, admin_id) <= 1)
);
CREATE INDEX family_log_family_idx ON family_log (family_id, id DESC);
CREATE TRIGGER family_log_immutable BEFORE UPDATE OR DELETE ON family_log FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Chosen by the phone, so a message sent twice over a bad connection is stored once.
ALTER TABLE messages ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX messages_request_once ON messages (sender_id, request_id) WHERE request_id IS NOT NULL;
CREATE INDEX messages_unread_idx ON messages (conversation_id, sender_id) WHERE conversation_id IS NOT NULL AND read_at IS NULL AND deleted_at IS NULL;

-- Pictures in private and family chat use the same private storage as support screenshots.
ALTER TABLE attachments DROP CONSTRAINT attachments_check,
  ADD COLUMN message_id bigint UNIQUE REFERENCES messages ON DELETE CASCADE,
  ADD CONSTRAINT attachments_one_use CHECK (num_nonnulls(support_message_id, report_id, message_id) <= 1);
DROP INDEX attachments_unused_idx;
CREATE INDEX attachments_unused_idx ON attachments (created_at) WHERE support_message_id IS NULL AND report_id IS NULL AND message_id IS NULL;
-- Finds the reports whose evidence shows a chat picture.
CREATE INDEX reports_evidence_idx ON reports USING gin ((evidence -> 'messages') jsonb_path_ops);

CREATE INDEX user_blocks_blocked_idx ON user_blocks (blocked_id);

INSERT INTO app_settings (key, value, description) VALUES
 ('family_max_members', '100', 'Most people in one family'),
 ('stranger_messages', '3', 'Private messages a person may send to somebody who is not a friend and has not answered');
UPDATE app_settings SET description = 'Words refused in room and family names, announcements and every chat' WHERE key = 'blocked_words';
