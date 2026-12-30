CREATE TABLE gift_categories (
  key text PRIMARY KEY,
  name text NOT NULL,
  name_ur text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  name_ur text NOT NULL DEFAULT '',
  category text NOT NULL REFERENCES gift_categories,
  price_coins bigint NOT NULL CHECK (price_coins > 0),
  image_url text NOT NULL DEFAULT '',
  animation_url text NOT NULL DEFAULT '',
  animation_ms int NOT NULL DEFAULT 2000 CHECK (animation_ms BETWEEN 0 AND 30000),
  enabled boolean NOT NULL DEFAULT true,
  available_from timestamptz,
  available_until timestamptz,
  sort_order int NOT NULL DEFAULT 0,
  golden_glory_position int UNIQUE CHECK (golden_glory_position BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((category = 'golden_glory') = (golden_glory_position IS NOT NULL)),
  -- The set is fixed: 5 million coins for the first gift, rising by 5 million to 50 million.
  CONSTRAINT golden_glory_price CHECK (golden_glory_position IS NULL OR price_coins = golden_glory_position * 5000000::bigint)
);
CREATE INDEX gifts_category_idx ON gifts (category, sort_order);
CREATE TRIGGER gifts_touch BEFORE UPDATE ON gifts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE FUNCTION keep_golden_glory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.golden_glory_position IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.golden_glory_position IS DISTINCT FROM OLD.golden_glory_position) THEN
    RAISE EXCEPTION 'the ten Golden Glory gifts are fixed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER gifts_keep_golden_glory BEFORE UPDATE OR DELETE ON gifts FOR EACH ROW EXECUTE FUNCTION keep_golden_glory();

CREATE TABLE gift_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id uuid NOT NULL REFERENCES gifts,
  sender_id uuid NOT NULL REFERENCES users,
  receiver_id uuid NOT NULL REFERENCES users,
  room_id uuid REFERENCES rooms ON DELETE SET NULL,
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 9999),
  unit_coins bigint NOT NULL CHECK (unit_coins > 0),
  total_coins bigint NOT NULL,
  receiver_earnings bigint NOT NULL CHECK (receiver_earnings >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','reversed')),
  ledger_transaction_id uuid NOT NULL UNIQUE REFERENCES ledger_transactions,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id),
  CHECK (total_coins = unit_coins * quantity)
);
CREATE INDEX gift_tx_sender_idx ON gift_transactions (sender_id, created_at DESC);
CREATE INDEX gift_tx_receiver_idx ON gift_transactions (receiver_id, created_at DESC);
CREATE INDEX gift_tx_gift_idx ON gift_transactions (gift_id, created_at DESC);
CREATE INDEX gift_tx_room_idx ON gift_transactions (room_id, created_at DESC);
CREATE INDEX gift_tx_at_idx ON gift_transactions (created_at);

-- Collection rows come only from real gift transactions; completion only from ten rows.
CREATE TABLE golden_glory_collections (
  user_id uuid NOT NULL REFERENCES users,
  gift_id uuid NOT NULL REFERENCES gifts,
  gift_transaction_id uuid NOT NULL REFERENCES gift_transactions,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, gift_id)
);
CREATE TABLE golden_glory_completions (
  user_id uuid PRIMARY KEY REFERENCES users,
  completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION check_golden_glory_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id
                 WHERE t.id = NEW.gift_transaction_id AND t.receiver_id = NEW.user_id AND t.gift_id = NEW.gift_id
                   AND t.status = 'completed' AND g.golden_glory_position IS NOT NULL) THEN
    RAISE EXCEPTION 'no matching Golden Glory gift transaction' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER golden_glory_row BEFORE INSERT OR UPDATE ON golden_glory_collections FOR EACH ROW EXECUTE FUNCTION check_golden_glory_row();
CREATE FUNCTION check_golden_glory_complete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT count(*) FROM golden_glory_collections WHERE user_id = NEW.user_id) < 10 THEN
    RAISE EXCEPTION 'collection is not complete' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER golden_glory_complete BEFORE INSERT OR UPDATE ON golden_glory_completions FOR EACH ROW EXECUTE FUNCTION check_golden_glory_complete();


CREATE TABLE frames (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  asset_url text NOT NULL DEFAULT '',
  animated boolean NOT NULL DEFAULT false,
  price_coins bigint CHECK (price_coins > 0),
  duration_days int CHECK (duration_days > 0),
  eligibility text NOT NULL DEFAULT 'all' CHECK (eligibility IN ('all','vip','svip','golden_glory','event')),
  min_level int NOT NULL DEFAULT 0 CHECK (min_level BETWEEN 0 AND 10),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE entrance_effects (LIKE frames INCLUDING ALL);
ALTER TABLE entrance_effects ADD COLUMN animation_ms int NOT NULL DEFAULT 3000 CHECK (animation_ms BETWEEN 0 AND 30000);
CREATE TABLE badges (LIKE frames INCLUDING ALL);

CREATE TABLE banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placement text NOT NULL CHECK (placement IN ('home','event','profile','promotion','vip','svip','golden_glory')),
  title text NOT NULL,
  image_url text NOT NULL,
  destination text NOT NULL DEFAULT '',
  priority int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX banners_placement_idx ON banners (placement, priority DESC) WHERE active;

CREATE TABLE vip_levels (
  level int PRIMARY KEY CHECK (level BETWEEN 1 AND 10),
  name text NOT NULL,
  -- NULL until the owner sets a price; a level without a price cannot be sold.
  price_coins bigint CHECK (price_coins > 0),
  required_spend bigint NOT NULL DEFAULT 0 CHECK (required_spend >= 0),
  duration_days int NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  renewal_price_coins bigint CHECK (renewal_price_coins > 0),
  frame_id uuid REFERENCES frames,
  badge_id uuid REFERENCES badges,
  entrance_effect_id uuid REFERENCES entrance_effects,
  privileges jsonb NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT false,
  CHECK (NOT enabled OR price_coins IS NOT NULL)
);
CREATE TABLE svip_levels (LIKE vip_levels INCLUDING ALL);
ALTER TABLE svip_levels
  ADD COLUMN eligibility jsonb NOT NULL DEFAULT '{}',
  ADD FOREIGN KEY (frame_id) REFERENCES frames,
  ADD FOREIGN KEY (badge_id) REFERENCES badges,
  ADD FOREIGN KEY (entrance_effect_id) REFERENCES entrance_effects;

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  vip_level int REFERENCES vip_levels,
  svip_level int REFERENCES svip_levels,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  ledger_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(vip_level, svip_level) = 1),
  CHECK (ends_at > starts_at)
);
CREATE INDEX memberships_user_idx ON memberships (user_id, ends_at DESC);
CREATE INDEX memberships_ends_idx ON memberships (ends_at);

CREATE TABLE inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  frame_id uuid REFERENCES frames,
  entrance_effect_id uuid REFERENCES entrance_effects,
  badge_id uuid REFERENCES badges,
  banner_id uuid REFERENCES banners,
  source text NOT NULL CHECK (source IN ('purchase','vip','svip','golden_glory','event','game','admin')),
  source_reference text NOT NULL,
  equipped boolean NOT NULL DEFAULT false,
  acquired_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  CHECK (num_nonnulls(frame_id, entrance_effect_id, badge_id, banner_id) = 1)
);
CREATE INDEX inventory_user_idx ON inventory (user_id, acquired_at DESC);
CREATE UNIQUE INDEX inventory_one_frame ON inventory (user_id) WHERE equipped AND frame_id IS NOT NULL;
CREATE UNIQUE INDEX inventory_one_entrance ON inventory (user_id) WHERE equipped AND entrance_effect_id IS NOT NULL;
