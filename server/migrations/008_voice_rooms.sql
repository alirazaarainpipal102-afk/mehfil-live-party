-- Live voice rooms: presence, microphone queue and time on the microphone.

-- The server renews seen_at while the phone is connected; a stay that is not renewed is ended.
ALTER TABLE room_visits ADD COLUMN seen_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX room_visits_open_idx ON room_visits (room_id) WHERE left_at IS NULL;

-- Muted by a moderator: only a moderator can undo it.
ALTER TABLE microphone_seats ADD COLUMN muted_by_moderator boolean NOT NULL DEFAULT false;

-- Somebody asking for the microphone, or invited to it.
CREATE TABLE mic_requests (
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('request','invite')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

-- Each finished stay on a microphone. Host hours are added up from this.
CREATE TABLE mic_sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  CHECK (ended_at >= started_at)
);
CREATE INDEX mic_sessions_user_idx ON mic_sessions (user_id, started_at);

INSERT INTO app_settings (key, value, description) VALUES
 ('public_rooms_enabled', 'true', 'People may open public rooms'),
 ('private_rooms_enabled', 'true', 'People may open password and invite-only rooms'),
 ('room_max_people', '500', 'Most people in one room at the same time'),
 ('room_max_moderators', '10', 'Most moderators in one room'),
 ('mic_min_level', '1', 'Lowest user level that may take a microphone'),
 ('blocked_words', '[]', 'Words refused in room titles, announcements and room chat');
