-- Uploaded artwork. Files are small and few (gift, frame and banner art), so the database holds them until an
-- object-storage account exists; src/content/media.ts is the only code that reads or writes this table.
CREATE TABLE media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sha256 text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('image/png','image/jpeg','image/webp','image/gif')),
  animated boolean NOT NULL,
  bytes int NOT NULL CHECK (bytes BETWEEN 1 AND 8388608),
  data bytea NOT NULL,
  created_by uuid REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE media_assets ALTER COLUMN data SET STORAGE EXTERNAL; -- images are already compressed
CREATE TRIGGER media_assets_immutable BEFORE UPDATE ON media_assets FOR EACH ROW EXECUTE FUNCTION forbid_change();

INSERT INTO app_settings (key, value, description) VALUES ('gifts_enabled', 'true', 'People can send gifts');

ALTER TABLE gifts ADD CONSTRAINT gift_window CHECK (available_until IS NULL OR available_from IS NULL OR available_until > available_from);

-- A sent gift is a record: it can only be reversed, and only together with its ledger reversal.
CREATE FUNCTION guard_gift_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  -- Deleting a room clears room_id.
  IF TG_OP = 'UPDATE' AND NEW.room_id IS NULL AND to_jsonb(NEW) - 'room_id' = to_jsonb(OLD) - 'room_id' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND NEW.status = 'reversed' AND to_jsonb(NEW) - 'status' = to_jsonb(OLD) - 'status'
     AND EXISTS (SELECT 1 FROM ledger_transactions WHERE reverses = OLD.ledger_transaction_id) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'gift transactions can only be reversed through the ledger' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER gift_transactions_guard BEFORE UPDATE OR DELETE ON gift_transactions FOR EACH ROW EXECUTE FUNCTION guard_gift_transaction();

-- A collected gift leaves a collection only when the transaction behind it was reversed.
CREATE FUNCTION guard_golden_glory_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM gift_transactions WHERE id = OLD.gift_transaction_id AND status = 'reversed') THEN
    RAISE EXCEPTION 'this Golden Glory gift was really received' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER golden_glory_row_removal BEFORE UPDATE OR DELETE ON golden_glory_collections FOR EACH ROW EXECUTE FUNCTION guard_golden_glory_removal();
CREATE FUNCTION guard_golden_glory_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR (SELECT count(*) FROM golden_glory_collections WHERE user_id = OLD.user_id) >= 10 THEN
    RAISE EXCEPTION 'a complete collection stays complete' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER golden_glory_completion_guard BEFORE UPDATE OR DELETE ON golden_glory_completions FOR EACH ROW EXECUTE FUNCTION guard_golden_glory_completion();
CREATE FUNCTION check_golden_glory_reward() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM golden_glory_completions WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Golden Glory rewards need a complete collection' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER inventory_golden_glory BEFORE INSERT OR UPDATE OF source ON inventory FOR EACH ROW WHEN (NEW.source = 'golden_glory') EXECUTE FUNCTION check_golden_glory_reward();

-- The one frame, entrance and badge that a complete collection unlocks.
CREATE TABLE golden_glory_rewards (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  frame_id uuid NOT NULL REFERENCES frames,
  entrance_effect_id uuid NOT NULL REFERENCES entrance_effects,
  badge_id uuid NOT NULL REFERENCES badges
);
WITH f AS (INSERT INTO frames (name, eligibility) VALUES ('Golden Glory Frame', 'golden_glory') RETURNING id),
     e AS (INSERT INTO entrance_effects (name, eligibility, animation_ms) VALUES ('Golden Glory Entrance', 'golden_glory', 6000) RETURNING id),
     b AS (INSERT INTO badges (name, eligibility) VALUES ('Golden Glory', 'golden_glory') RETURNING id)
INSERT INTO golden_glory_rewards (frame_id, entrance_effect_id, badge_id) SELECT f.id, e.id, b.id FROM f, e, b;
CREATE TRIGGER golden_glory_rewards_fixed BEFORE UPDATE OR DELETE ON golden_glory_rewards FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE FUNCTION keep_golden_glory_item() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM golden_glory_rewards WHERE OLD.id IN (frame_id, entrance_effect_id, badge_id))
     AND (NOT NEW.active OR NEW.eligibility <> 'golden_glory' OR NEW.price_coins IS NOT NULL OR NEW.duration_days IS NOT NULL OR NEW.min_level <> 0) THEN
    RAISE EXCEPTION 'the Golden Glory rewards are permanent and not for sale' USING ERRCODE = 'restrict_violation', CONSTRAINT = 'golden_glory_reward';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER frames_golden_glory BEFORE UPDATE ON frames FOR EACH ROW EXECUTE FUNCTION keep_golden_glory_item();
CREATE TRIGGER entrance_effects_golden_glory BEFORE UPDATE ON entrance_effects FOR EACH ROW EXECUTE FUNCTION keep_golden_glory_item();
CREATE TRIGGER badges_golden_glory BEFORE UPDATE ON badges FOR EACH ROW EXECUTE FUNCTION keep_golden_glory_item();
