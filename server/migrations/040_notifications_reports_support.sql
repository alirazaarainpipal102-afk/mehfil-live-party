-- Notification delivery, the moderation center and the support center.

-- Firebase now identifies an app install by an installation ID (fid); older app libraries still give a token.
ALTER TABLE push_devices ADD COLUMN id_type text NOT NULL DEFAULT 'token' CHECK (id_type IN ('fid','token'));
-- Push follows the sign-in: a session that ended gets nothing more.
ALTER TABLE push_devices ADD COLUMN session_id uuid REFERENCES sessions ON DELETE CASCADE;
CREATE INDEX push_devices_session_idx ON push_devices (session_id);

ALTER TABLE notification_campaigns
  ADD COLUMN title_ur text NOT NULL DEFAULT '',
  ADD COLUMN body_ur text NOT NULL DEFAULT '',
  -- Sending goes through users in id order; after a restart it continues behind this one.
  ADD COLUMN last_user_id uuid,
  ADD COLUMN recipients int NOT NULL DEFAULT 0,
  ADD COLUMN finished_at timestamptz;
CREATE INDEX campaigns_created_idx ON notification_campaigns (created_at DESC);

-- When to push next; NULL: finished. Messages older than an hour are never pushed, only shown in the app.
ALTER TABLE notifications ADD COLUMN push_at timestamptz DEFAULT now(), ADD COLUMN push_attempts int NOT NULL DEFAULT 0;
CREATE INDEX notifications_push_idx ON notifications (push_at) WHERE push_at IS NOT NULL;
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

ALTER TABLE reports
  ADD COLUMN number bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  ADD COLUMN transaction_reference text,
  -- What was reported, so one person cannot open the same case twice.
  ADD COLUMN subject_key text NOT NULL DEFAULT gen_random_uuid()::text,
  ADD COLUMN outcome text CHECK (outcome IN ('action_taken','no_violation','resolved','duplicate')),
  ADD COLUMN closed_by uuid REFERENCES admin_accounts,
  ADD CONSTRAINT closed_with_outcome CHECK ((status = 'closed') = (outcome IS NOT NULL AND closed_at IS NOT NULL));
CREATE UNIQUE INDEX reports_one_open ON reports (reporter_id, subject_key) WHERE status <> 'closed';
CREATE INDEX reports_created_idx ON reports (created_at DESC);
CREATE INDEX reports_assigned_idx ON reports (assigned_to) WHERE status <> 'closed';

-- The history of a case is kept in the same unchangeable table as actions against people.
ALTER TABLE moderation_actions DROP CONSTRAINT moderation_actions_action_check,
  ADD CONSTRAINT moderation_actions_action_check CHECK (action IN
    ('warning','restrict_messaging','restrict_rooms','suspend','ban','lift','verify','unverify','assign_case','note','close_case','reopen_case')),
  ADD CONSTRAINT action_has_subject CHECK (num_nonnulls(report_id, user_id) >= 1);
CREATE INDEX moderation_report_idx ON moderation_actions (report_id, id);

ALTER TABLE support_tickets ADD COLUMN resolved_at timestamptz;
CREATE INDEX support_tickets_updated_idx ON support_tickets (updated_at DESC);
CREATE INDEX support_tickets_assigned_idx ON support_tickets (assigned_to) WHERE status NOT IN ('resolved','closed');
-- Replaced by the attachments table; nothing ever wrote it.
ALTER TABLE support_messages DROP COLUMN attachment_url;

-- Private screenshots for tickets and reports. Kept in the database, not in public file storage.
CREATE TABLE attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  support_message_id bigint REFERENCES support_messages ON DELETE CASCADE,
  report_id uuid REFERENCES reports ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 3145728),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(support_message_id, report_id) <= 1)
);
CREATE INDEX attachments_message_idx ON attachments (support_message_id);
CREATE INDEX attachments_report_idx ON attachments (report_id);
CREATE INDEX attachments_unused_idx ON attachments (created_at) WHERE support_message_id IS NULL AND report_id IS NULL;

INSERT INTO admin_permissions (key, description) VALUES ('support.escalated', 'Answer support tickets that were escalated as financial disputes');
INSERT INTO admin_role_permissions VALUES ('super_admin', 'support.escalated'), ('finance_admin', 'support.escalated');
