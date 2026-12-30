-- Rankings are read from the gifts themselves. Events are competitions over the same gifts, with a start, an end and rewards.

ALTER TABLE events
  ADD COLUMN description_ur text NOT NULL DEFAULT '',
  -- Who competes. Empty: an announcement with dates and no competition.
  ADD COLUMN board text CHECK (board IN ('givers','receivers','rooms','hosts','families','agencies')),
  -- Daily, weekly and monthly events can start again by themselves.
  ADD COLUMN repeats boolean NOT NULL DEFAULT false,
  -- The event this one repeats.
  ADD COLUMN previous_id uuid UNIQUE REFERENCES events,
  ADD COLUMN status_reason text,
  ADD COLUMN published_at timestamptz,
  ADD COLUMN settled_at timestamptz,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT event_rewards_need_a_board CHECK (board IS NOT NULL OR rewards = '[]'),
  ADD CONSTRAINT event_repeat_kind CHECK (NOT repeats OR kind IN ('daily','weekly','monthly'));
CREATE TRIGGER events_touch BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE INDEX events_status_idx ON events (status, ends_at DESC);

-- The rules of a competition cannot change once it has started, and a finished one stays as it is.
CREATE FUNCTION guard_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('settled','cancelled') THEN
    RAISE EXCEPTION 'this event is over' USING ERRCODE = 'restrict_violation', CONSTRAINT = 'event_over';
  END IF;
  IF OLD.status = 'published' AND OLD.starts_at <= now()
     AND (NEW.status = 'draft' OR (NEW.kind, NEW.board, NEW.starts_at, NEW.ends_at, NEW.eligibility, NEW.rewards) IS DISTINCT FROM (OLD.kind, OLD.board, OLD.starts_at, OLD.ends_at, OLD.eligibility, OLD.rewards)) THEN
    RAISE EXCEPTION 'the rules of a started event are fixed' USING ERRCODE = 'restrict_violation', CONSTRAINT = 'event_started';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER events_guard BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION guard_event();

-- Final results, written once when an event ends.
ALTER TABLE event_scores
  ADD COLUMN place int NOT NULL CHECK (place > 0),
  -- Who gets the reward: the person, or the owner of the room, family or agency at that moment.
  ADD COLUMN winner_id uuid NOT NULL REFERENCES users,
  ADD CONSTRAINT event_place UNIQUE (event_id, place);
CREATE TRIGGER event_scores_immutable BEFORE UPDATE ON event_scores FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE event_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  place int NOT NULL,
  -- Position in the event's list of rewards.
  reward int NOT NULL,
  user_id uuid NOT NULL REFERENCES users,
  inventory_id uuid NOT NULL UNIQUE REFERENCES inventory,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES admin_accounts,
  revoke_reason text,
  FOREIGN KEY (event_id, place) REFERENCES event_scores (event_id, place),
  UNIQUE (event_id, place, reward),
  CHECK (num_nonnulls(revoked_at, revoked_by, revoke_reason) IN (0, 3))
);
CREATE INDEX event_awards_user_idx ON event_awards (user_id);
