-- The logo, the room, the level and the tasks of a family.

-- Points only ever come from finished tasks. They are for the level and can never become coins.
ALTER TABLE families
  ADD COLUMN points bigint NOT NULL DEFAULT 0 CHECK (points >= 0),
  ADD CONSTRAINT families_logo CHECK (logo_url ~ '^(/v1/pictures/[0-9a-f-]{36})?$');

-- Level n begins at 50 * n * (n - 1) points: 100, 300, 600, 1000 ... Level 30 is the last.
CREATE FUNCTION family_level(points bigint) RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT least(30, floor((1 + sqrt(1 + (points * 2) / 25.0::float8)) / 2))::int $$;

-- A family has one room at a time, and its owner is the owner of the family.
CREATE UNIQUE INDEX rooms_family_open ON rooms (family_id) WHERE family_id IS NOT NULL AND status <> 'closed';

-- What a family does together in a day or a week.
CREATE TABLE family_tasks (
  key text PRIMARY KEY,
  per text NOT NULL CHECK (per IN ('day','week')),
  goal int NOT NULL CHECK (goal BETWEEN 1 AND 1000000),
  points int NOT NULL CHECK (points BETWEEN 1 AND 10000),
  enabled boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL
);
INSERT INTO family_tasks (key, per, goal, points, sort_order) VALUES
 ('checkin', 'day', 5, 20, 1),
 ('chat', 'day', 5, 20, 2),
 ('room', 'day', 5, 20, 3),
 ('mic', 'day', 60, 30, 4),
 ('checkin_week', 'week', 30, 100, 5),
 ('mic_week', 'week', 600, 150, 6),
 ('gifts_week', 'week', 50, 150, 7);

-- A person signs in for one family a day, also when they change family.
CREATE TABLE family_checkins (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  family_id uuid NOT NULL REFERENCES families ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
CREATE INDEX family_checkins_family_idx ON family_checkins (family_id, day);

-- Points a family collected. The key lets it collect each task once in its day or week.
CREATE TABLE family_task_rewards (
  family_id uuid NOT NULL REFERENCES families,
  task_key text NOT NULL REFERENCES family_tasks,
  starts_on date NOT NULL,
  points int NOT NULL CHECK (points > 0),
  collected_by uuid NOT NULL REFERENCES users,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, task_key, starts_on)
);
CREATE TRIGGER family_task_rewards_immutable BEFORE UPDATE OR DELETE ON family_task_rewards FOR EACH ROW EXECUTE FUNCTION forbid_change();

INSERT INTO app_settings (key, value, description) VALUES ('family_places_per_level', '2', 'More places in a family for every level above the first');
