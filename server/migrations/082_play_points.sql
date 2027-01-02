-- Games of chance are played with play points. Play points are free, come once a day, and exist only inside these games:
-- nothing here refers to wallets, gifts, orders or withdrawals, and no ranking counts them.
INSERT INTO games (key, name, enabled) VALUES
  ('teenpatti', 'Teen Patti', true), ('teen_haath', 'Teen Haath', true), ('dawat', 'Greedy Dawat', true), ('dawat_pro', 'Greedy Dawat Pro', true), ('dawat_line', 'Greedy Dawat Line', true), ('lucky_wheel', 'Lucky Wheel', true), ('dice', 'Dice', true),
  ('play_points', 'Play points', true);

CREATE TABLE play_accounts (
  user_id uuid PRIMARY KEY REFERENCES users,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0)
);
CREATE TABLE play_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users,
  amount bigint NOT NULL CHECK (amount <> 0),
  balance_after bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN ('daily','bet','win','buy_in','cash_out','refund')),
  game_key text NOT NULL REFERENCES games,
  -- What caused it. The same event is never counted twice.
  reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, reference),
  CHECK ((amount < 0) = (kind IN ('bet','buy_in')))
);
CREATE INDEX play_entries_user_idx ON play_entries (user_id, id DESC);

-- Writing an entry is the only way a balance changes, as with coins.
CREATE FUNCTION apply_play_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO play_accounts (user_id) VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  UPDATE play_accounts SET balance = balance + NEW.amount WHERE user_id = NEW.user_id RETURNING balance INTO NEW.balance_after;
  RETURN NEW;
END $$;
CREATE TRIGGER play_entries_apply BEFORE INSERT ON play_entries FOR EACH ROW EXECUTE FUNCTION apply_play_entry();
CREATE FUNCTION guard_play_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.balance <> 0 THEN RAISE EXCEPTION 'play accounts start empty' USING ERRCODE = 'restrict_violation'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR pg_trigger_depth() < 2) THEN RAISE EXCEPTION 'play points change only through entries' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER play_accounts_guard BEFORE INSERT OR UPDATE ON play_accounts FOR EACH ROW EXECUTE FUNCTION guard_play_account();
CREATE TRIGGER play_accounts_no_delete BEFORE DELETE ON play_accounts FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER play_entries_immutable BEFORE UPDATE OR DELETE ON play_entries FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- One round for everybody. `number` is the moment it opened, in milliseconds. The result is drawn after `closes_at`.
CREATE TABLE play_rounds (
  game_key text NOT NULL REFERENCES games,
  number bigint NOT NULL,
  closes_at timestamptz NOT NULL,
  result jsonb,
  settled_at timestamptz,
  PRIMARY KEY (game_key, number),
  CHECK ((result IS NULL) = (settled_at IS NULL))
);
CREATE INDEX play_rounds_due ON play_rounds (closes_at) WHERE settled_at IS NULL;
CREATE FUNCTION guard_play_round() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.settled_at IS NOT NULL THEN RAISE EXCEPTION 'a drawn result is final' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER play_rounds_final BEFORE UPDATE ON play_rounds FOR EACH ROW EXECUTE FUNCTION guard_play_round();

CREATE TABLE play_bets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_key text NOT NULL,
  number bigint NOT NULL,
  user_id uuid NOT NULL REFERENCES users,
  request_id uuid NOT NULL,
  spot text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  -- NULL until the result is drawn.
  won bigint CHECK (won >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (game_key, number) REFERENCES play_rounds,
  UNIQUE (user_id, request_id)
);
CREATE INDEX play_bets_round_idx ON play_bets (game_key, number, user_id);

-- Greedy Dawat Line: everybody spins alone.
CREATE TABLE play_spins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  request_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  lines int NOT NULL CHECK (lines BETWEEN 1 AND 5),
  grid jsonb NOT NULL,
  won bigint NOT NULL CHECK (won >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);
CREATE INDEX play_spins_at_idx ON play_spins (created_at);
CREATE TRIGGER play_spins_immutable BEFORE UPDATE OR DELETE ON play_spins FOR EACH ROW EXECUTE FUNCTION forbid_change();
