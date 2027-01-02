-- Chat bubbles, profile banners, name tags, mic waves and room backgrounds: decorations with one shape, told apart by kind.
CREATE TABLE decorations (LIKE frames INCLUDING ALL);
ALTER TABLE decorations
  ADD COLUMN kind text NOT NULL CHECK (kind IN ('bubble','banner','name_tag','mic_wave','background')),
  ADD UNIQUE (id, kind),
  ADD CONSTRAINT decorations_not_golden_glory CHECK (eligibility <> 'golden_glory');

-- price_coins and duration_days are the first offer of an item; more_offers holds others, such as
-- [{"days": 30, "coins": 300}, {"days": null, "coins": 900}], where null means for ever.
CREATE FUNCTION valid_offers(o jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(o) <> 'array' THEN false ELSE jsonb_array_length(o) <= 4 AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(o) e WHERE jsonb_typeof(e->'coins') IS DISTINCT FROM 'number' OR (e->>'coins')::numeric < 1 OR (e->>'coins')::numeric % 1 <> 0
      OR coalesce(jsonb_typeof(e->'days'), '') NOT IN ('number', 'null') OR (e->>'days')::numeric < 1 OR (e->>'days')::numeric % 1 <> 0) END
$$;
ALTER TABLE frames ADD COLUMN more_offers jsonb NOT NULL DEFAULT '[]' CHECK (valid_offers(more_offers)), ADD CONSTRAINT frames_offers CHECK (price_coins IS NOT NULL OR more_offers = '[]');
ALTER TABLE entrance_effects ADD COLUMN more_offers jsonb NOT NULL DEFAULT '[]' CHECK (valid_offers(more_offers)), ADD CONSTRAINT entrance_effects_offers CHECK (price_coins IS NOT NULL OR more_offers = '[]');
ALTER TABLE badges ADD COLUMN more_offers jsonb NOT NULL DEFAULT '[]' CHECK (valid_offers(more_offers)), ADD CONSTRAINT badges_offers CHECK (price_coins IS NOT NULL OR more_offers = '[]');
ALTER TABLE decorations ADD COLUMN more_offers jsonb NOT NULL DEFAULT '[]' CHECK (valid_offers(more_offers)), ADD CONSTRAINT decorations_offers CHECK (price_coins IS NOT NULL OR more_offers = '[]');

ALTER TABLE inventory
  DROP CONSTRAINT inventory_check,
  ADD COLUMN decoration_id uuid,
  ADD COLUMN decoration_kind text,
  ADD FOREIGN KEY (decoration_id, decoration_kind) REFERENCES decorations (id, kind),
  ADD CONSTRAINT inventory_decoration CHECK ((decoration_id IS NULL) = (decoration_kind IS NULL)),
  ADD CONSTRAINT inventory_one_item CHECK (num_nonnulls(frame_id, entrance_effect_id, badge_id, banner_id, decoration_id) = 1);
CREATE UNIQUE INDEX inventory_one_decoration ON inventory (user_id, decoration_kind) WHERE equipped AND decoration_id IS NOT NULL;

-- Each level also gives a chat bubble.
ALTER TABLE vip_levels ADD COLUMN bubble_id uuid REFERENCES decorations;
ALTER TABLE svip_levels ADD COLUMN bubble_id uuid REFERENCES decorations;

-- A person with the privilege may choose to come into rooms without being announced.
ALTER TABLE profiles ADD COLUMN hidden_entry boolean NOT NULL DEFAULT false;

-- A period is paid for, or given by an administrator with a reason. Only a given one can be ended early.
ALTER TABLE memberships
  ADD COLUMN granted_by uuid REFERENCES admin_accounts,
  ADD COLUMN grant_reason text,
  ADD CONSTRAINT memberships_paid_or_given CHECK (num_nonnulls(ledger_transaction_id, granted_by) <= 1 AND (granted_by IS NULL) = (grant_reason IS NULL));
CREATE OR REPLACE FUNCTION guard_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - 'reminded_at' - 'end_notified_at' = to_jsonb(OLD) - 'reminded_at' - 'end_notified_at' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.granted_by IS NOT NULL AND NEW.ends_at < OLD.ends_at AND to_jsonb(NEW) - 'ends_at' - 'end_notified_at' = to_jsonb(OLD) - 'ends_at' - 'end_notified_at' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'a membership period is a record of a purchase' USING ERRCODE = 'restrict_violation';
END $$;
