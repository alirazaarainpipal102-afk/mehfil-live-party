-- Rankings give badges and never coins: the first three of every finished day, week and month wear one for as long again.
-- Also the banner an administrator shows to everybody at once.

-- The badge of each place. 'event' holds the usual badges for the winners of an event, offered in the form.
CREATE TABLE ranking_badges (
  board text NOT NULL CHECK (board IN ('givers','receivers','rooms','hosts','families','agencies','players','lucky','golden_glory','event')),
  place int NOT NULL CHECK (place BETWEEN 1 AND 3),
  badge_id uuid NOT NULL UNIQUE REFERENCES badges,
  PRIMARY KEY (board, place)
);
WITH n(board, place, id, name) AS (
  SELECT b.key, m.place, gen_random_uuid(), CASE WHEN b.key = 'event' THEN m.event ELSE m.metal || ' ' || b.name END
  FROM (VALUES ('givers','Top Rich'),('receivers','Top Charm'),('rooms','Top Room'),('hosts','Top Host'),('families','Top Family'),('agencies','Top Agency'),('players','Top Player'),('lucky','Top Lucky'),('golden_glory','Top Golden Glory'),('event','')) AS b(key, name),
       (VALUES (1,'Gold','Event Champion'),(2,'Silver','Event Runner-up'),(3,'Bronze','Event Third Place')) AS m(place, metal, event)
), b AS (INSERT INTO badges (id, name, eligibility) SELECT id, name, 'event' FROM n RETURNING id)
INSERT INTO ranking_badges SELECT n.board, n.place, n.id FROM n JOIN b USING (id);

-- Periods that ended before this moment give nothing. null: switched off.
INSERT INTO app_settings (key, value, description) VALUES ('ranking_badges_since', to_jsonb(now()), 'Rankings give badges for days, weeks and months that end after this moment; null: they give none');

-- One row for each finished ranking, so that it is rewarded once.
CREATE TABLE ranking_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board text NOT NULL,
  period text NOT NULL CHECK (period IN ('day','week','month')),
  from_at timestamptz NOT NULL,
  until_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board, period, from_at)
);
CREATE TRIGGER ranking_results_immutable BEFORE UPDATE OR DELETE ON ranking_results FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TABLE ranking_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id uuid NOT NULL REFERENCES ranking_results,
  place int NOT NULL CHECK (place BETWEEN 1 AND 3),
  subject_id uuid NOT NULL,
  score bigint NOT NULL CHECK (score > 0),
  -- The person, or the owner of the room, family or agency at that moment.
  user_id uuid NOT NULL REFERENCES users,
  inventory_id uuid NOT NULL UNIQUE REFERENCES inventory,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES admin_accounts,
  revoke_reason text,
  UNIQUE (result_id, place),
  CHECK (num_nonnulls(revoked_at, revoked_by, revoke_reason) IN (0, 3))
);
CREATE INDEX ranking_awards_user_idx ON ranking_awards (user_id);

CREATE TABLE global_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL,
  body_ur text NOT NULL DEFAULT '',
  -- Opens this event when it is tapped.
  event_id uuid REFERENCES events,
  created_by uuid NOT NULL REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Whoever opens the app before this moment still sees it.
  until_at timestamptz NOT NULL CHECK (until_at > created_at),
  ended_at timestamptz,
  ended_by uuid REFERENCES admin_accounts,
  CHECK ((ended_at IS NULL) = (ended_by IS NULL))
);
CREATE INDEX global_banners_time_idx ON global_banners (created_at DESC);
