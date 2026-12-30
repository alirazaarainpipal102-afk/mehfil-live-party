-- Games are free and give points only. Nothing here touches wallets.

-- Weekly room rewards are a weekly event for rooms that repeats; events already fix results and give the items.
DELETE FROM games WHERE key = 'weekly_room_rewards';
UPDATE games SET enabled = true WHERE key IN ('ludo','trivia','word','mini');

ALTER TABLE game_questions
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT game_question_shape CHECK (
    (game_key = 'trivia' AND jsonb_typeof(choices) = 'array' AND jsonb_array_length(choices) BETWEEN 2 AND 4 AND choices ? answer)
    OR (game_key = 'word' AND choices = '[]' AND char_length(answer) BETWEEN 3 AND 14));
CREATE UNIQUE INDEX game_questions_once ON game_questions (game_key, language, md5(question), md5(answer));

ALTER TABLE game_sessions
  ADD COLUMN mode text NOT NULL DEFAULT '',
  ADD COLUMN language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','ur')),
  ADD COLUMN max_players int NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 1 AND 12),
  -- When the server moves on by itself.
  ADD COLUMN deadline timestamptz,
  ADD COLUMN started_at timestamptz,
  -- A voided match counts for no ranking.
  ADD COLUMN voided_at timestamptz,
  ADD COLUMN voided_by uuid REFERENCES admin_accounts,
  ADD COLUMN void_reason text,
  ADD CONSTRAINT game_void CHECK (num_nonnulls(voided_at, voided_by, void_reason) IN (0, 3));
CREATE INDEX game_sessions_due ON game_sessions (deadline) WHERE status IN ('waiting','playing');
CREATE INDEX game_sessions_open ON game_sessions (game_key, mode, created_at) WHERE status = 'waiting';
CREATE INDEX game_sessions_counted ON game_sessions (finished_at) WHERE status = 'finished' AND voided_at IS NULL;

ALTER TABLE game_players
  ADD COLUMN points int NOT NULL DEFAULT 0 CHECK (points >= 0),
  ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN left_at timestamptz;
-- One table at a time.
CREATE UNIQUE INDEX game_players_one_table ON game_players (user_id) WHERE active;

-- Everything that happened at a table, for complaints about cheating.
CREATE TABLE game_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES game_sessions ON DELETE CASCADE,
  -- NULL: the server itself, for example the next question.
  user_id uuid REFERENCES users,
  -- The server moved because the player's time was over.
  automatic boolean NOT NULL DEFAULT false,
  move jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_moves_session_idx ON game_moves (session_id, id);
CREATE TRIGGER game_moves_immutable BEFORE UPDATE ON game_moves FOR EACH ROW EXECUTE FUNCTION forbid_change();

ALTER TABLE blind_box_rewards ADD COLUMN days int CHECK (days > 0), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
-- The box is free and opens once a day, in Pakistan time.
ALTER TABLE game_rewards ADD COLUMN opened_on date, ADD CONSTRAINT blind_box_day CHECK ((blind_box_reward_id IS NULL) = (opened_on IS NULL));
CREATE UNIQUE INDEX blind_box_once_a_day ON game_rewards (user_id, opened_on) WHERE opened_on IS NOT NULL;
CREATE INDEX blind_box_by_reward ON game_rewards (blind_box_reward_id) WHERE blind_box_reward_id IS NOT NULL;
CREATE TRIGGER game_rewards_immutable BEFORE UPDATE OR DELETE ON game_rewards FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Tournaments are events over game points.
ALTER TABLE events DROP CONSTRAINT events_board_check, ADD CONSTRAINT events_board_check CHECK (board IN ('givers','receivers','rooms','hosts','families','agencies','players'));
ALTER TABLE events DROP CONSTRAINT events_kind_check, ADD CONSTRAINT events_kind_check CHECK (kind IN ('daily','weekly','monthly','gift','room','family','host','seasonal','promotion','game'));

ALTER TABLE reports ADD COLUMN target_game_id uuid REFERENCES game_sessions ON DELETE SET NULL;
