CREATE TABLE games (
  key text PRIMARY KEY,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE game_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_key text NOT NULL REFERENCES games,
  language text NOT NULL CHECK (language IN ('en','ur')),
  difficulty int NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
  question text NOT NULL,
  choices jsonb NOT NULL DEFAULT '[]',
  answer text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX game_questions_idx ON game_questions (game_key, language, difficulty) WHERE active;
CREATE TABLE game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_key text NOT NULL REFERENCES games,
  room_id uuid REFERENCES rooms ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','playing','finished','cancelled')),
  state jsonb NOT NULL DEFAULT '{}',
  version int NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX game_sessions_game_idx ON game_sessions (game_key, created_at DESC);
CREATE TABLE game_players (
  session_id uuid NOT NULL REFERENCES game_sessions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users,
  seat int NOT NULL,
  score int NOT NULL DEFAULT 0,
  place int,
  PRIMARY KEY (session_id, user_id),
  UNIQUE (session_id, seat)
);
CREATE INDEX game_players_user_idx ON game_players (user_id);
-- Published odds. Weights are whole numbers; the app shows weight / total.
CREATE TABLE blind_box_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  weight int NOT NULL CHECK (weight > 0),
  frame_id uuid REFERENCES frames,
  entrance_effect_id uuid REFERENCES entrance_effects,
  badge_id uuid REFERENCES badges,
  active boolean NOT NULL DEFAULT true,
  CHECK (num_nonnulls(frame_id, entrance_effect_id, badge_id) <= 1)
);
CREATE TABLE game_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  game_key text NOT NULL REFERENCES games,
  session_id uuid REFERENCES game_sessions,
  blind_box_reward_id uuid REFERENCES blind_box_rewards,
  inventory_id uuid REFERENCES inventory,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_rewards_user_idx ON game_rewards (user_id, created_at DESC);

CREATE TABLE rankings (
  board text NOT NULL,
  period text NOT NULL CHECK (period IN ('day','week','month','all')),
  period_start date NOT NULL,
  subject_id uuid NOT NULL,
  score bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (board, period, period_start, subject_id)
);
CREATE INDEX rankings_top_idx ON rankings (board, period, period_start, score DESC);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  title_ur text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('daily','weekly','monthly','gift','room','family','host','seasonal','promotion')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  eligibility jsonb NOT NULL DEFAULT '{}',
  rewards jsonb NOT NULL DEFAULT '[]',
  banner_id uuid REFERENCES banners,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','settled','cancelled')),
  created_by uuid REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX events_time_idx ON events (starts_at, ends_at) WHERE status = 'published';
CREATE TABLE event_scores (
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  subject_id uuid NOT NULL,
  score bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, subject_id)
);
CREATE INDEX event_scores_top_idx ON event_scores (event_id, score DESC);

CREATE TABLE notification_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('announcement','individual','promotion','recharge','event','maintenance','system')),
  title text NOT NULL,
  body text NOT NULL,
  audience jsonb NOT NULL DEFAULT '{"all": true}',
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','sending','sent','cancelled')),
  created_by uuid NOT NULL REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaigns_due_idx ON notification_campaigns (scheduled_at) WHERE status = 'scheduled';
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  campaign_id uuid REFERENCES notification_campaigns,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  data jsonb NOT NULL DEFAULT '{}',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id)
);
CREATE INDEX notifications_user_idx ON notifications (user_id, id DESC);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('user','room','chat','harassment','fraud','payment','seller','family','cheating')),
  target_user_id uuid REFERENCES users,
  target_room_id uuid REFERENCES rooms ON DELETE SET NULL,
  target_message_id bigint REFERENCES messages ON DELETE SET NULL,
  target_family_id uuid REFERENCES families ON DELETE SET NULL,
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 2000),
  -- Copy of what was reported, kept if the original is removed.
  evidence jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','closed')),
  assigned_to uuid REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX reports_status_idx ON reports (status, created_at);
CREATE INDEX reports_target_user_idx ON reports (target_user_id);

CREATE TABLE moderation_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id uuid REFERENCES reports,
  user_id uuid REFERENCES users,
  admin_id uuid NOT NULL REFERENCES admin_accounts,
  action text NOT NULL CHECK (action IN ('warning','restrict_messaging','restrict_rooms','suspend','ban','lift','verify','unverify','close_case')),
  reason text NOT NULL,
  until timestamptz,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_user_idx ON moderation_actions (user_id, id DESC);
CREATE TRIGGER moderation_actions_immutable BEFORE UPDATE OR DELETE ON moderation_actions FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  user_id uuid NOT NULL REFERENCES users,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 120),
  category text NOT NULL DEFAULT 'general',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_for_user','resolved','closed')),
  transaction_reference text,
  escalated boolean NOT NULL DEFAULT false,
  assigned_to uuid REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_status_idx ON support_tickets (status, updated_at);
CREATE INDEX support_tickets_user_idx ON support_tickets (user_id);
CREATE TRIGGER support_tickets_touch BEFORE UPDATE ON support_tickets FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TABLE support_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES support_tickets ON DELETE CASCADE,
  user_id uuid REFERENCES users,
  admin_id uuid REFERENCES admin_accounts,
  body text NOT NULL,
  attachment_url text,
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, admin_id) = 1)
);
CREATE INDEX support_messages_ticket_idx ON support_messages (ticket_id, id);
