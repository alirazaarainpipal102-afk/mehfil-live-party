-- VIP and SVIP levels, their rules, and what a membership gives. Every level stays disabled and without a price
-- until the owner sets one in the panel.
ALTER TABLE vip_levels
  ADD COLUMN requires_previous boolean NOT NULL DEFAULT false,
  ADD COLUMN renewable boolean NOT NULL DEFAULT true,
  -- After the end, the renewal price is still offered for this many days.
  ADD COLUMN renewal_grace_days int NOT NULL DEFAULT 0 CHECK (renewal_grace_days BETWEEN 0 AND 365),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT vip_first_level CHECK (level > 1 OR NOT requires_previous);
ALTER TABLE svip_levels
  ADD COLUMN requires_previous boolean NOT NULL DEFAULT false,
  ADD COLUMN renewable boolean NOT NULL DEFAULT true,
  ADD COLUMN renewal_grace_days int NOT NULL DEFAULT 0 CHECK (renewal_grace_days BETWEEN 0 AND 365),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT svip_first_level CHECK (level > 1 OR NOT requires_previous);
CREATE TRIGGER vip_levels_touch BEFORE UPDATE ON vip_levels FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER svip_levels_touch BEFORE UPDATE ON svip_levels FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- One row is one paid period. Renewing adds a row that starts where the last one ends.
ALTER TABLE memberships
  ADD COLUMN reminded_at timestamptz,
  ADD COLUMN end_notified_at timestamptz;
CREATE FUNCTION guard_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - 'reminded_at' - 'end_notified_at' = to_jsonb(OLD) - 'reminded_at' - 'end_notified_at' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'a membership period is a record of a purchase' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER memberships_guard BEFORE UPDATE OR DELETE ON memberships FOR EACH ROW EXECUTE FUNCTION guard_membership();

CREATE VIEW active_memberships AS
  SELECT m.user_id, 'vip' AS track, m.vip_level AS level, m.ends_at, l.privileges FROM memberships m JOIN vip_levels l ON l.level = m.vip_level WHERE m.starts_at <= now() AND m.ends_at > now()
  UNION ALL
  SELECT m.user_id, 'svip', m.svip_level, m.ends_at, l.privileges FROM memberships m JOIN svip_levels l ON l.level = m.svip_level WHERE m.starts_at <= now() AND m.ends_at > now();

-- Purchased Coins a person has really spent on gifts, items and memberships. Reversed gifts do not count.
CREATE FUNCTION coins_spent(person uuid) RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT greatest(0, coalesce(-sum(e.amount), 0))::bigint
  FROM accounts a JOIN ledger_entries e ON e.account_id = a.id JOIN ledger_transactions t ON t.id = e.transaction_id LEFT JOIN ledger_transactions o ON o.id = t.reverses
  WHERE a.user_id = person AND a.kind = 'purchased_coins' AND coalesce(o.type, t.type) IN ('gift', 'item_purchase', 'membership')
$$;

-- Items that come with a membership point to the paid period they last until.
CREATE FUNCTION check_membership_item() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships m WHERE m.id::text = NEW.source_reference AND m.user_id = NEW.user_id AND m.ends_at = NEW.expires_at
                 AND CASE NEW.source WHEN 'vip' THEN m.vip_level ELSE m.svip_level END IS NOT NULL) THEN
    RAISE EXCEPTION 'no membership behind this item' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER inventory_membership BEFORE INSERT OR UPDATE OF source, source_reference, user_id ON inventory
  FOR EACH ROW WHEN (NEW.source IN ('vip', 'svip')) EXECUTE FUNCTION check_membership_item();
CREATE INDEX inventory_acquired_idx ON inventory (acquired_at DESC);
