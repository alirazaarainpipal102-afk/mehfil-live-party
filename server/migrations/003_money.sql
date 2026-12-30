-- Double-entry ledger. Coins and earnings are different units and can never be exchanged for one
-- another inside a transaction: every transaction must sum to zero separately in each unit.
-- Platform (sys_*) accounts take part in every transaction, so they keep no running balance: one shared
-- row would make all gifts wait for each other. Their totals are summed from the entries.
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users ON DELETE RESTRICT,
  kind text NOT NULL,
  unit text NOT NULL GENERATED ALWAYS AS (
    CASE WHEN kind IN ('purchased_coins','seller_inventory','sys_coins_issued','sys_coins_spent') THEN 'coin' ELSE 'earning' END) STORED,
  balance bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_owner CHECK (
    (user_id IS NOT NULL AND kind IN ('purchased_coins','seller_inventory','eligible_earnings','pending_earnings','reserved_withdrawal'))
    OR (user_id IS NULL AND kind IN ('sys_coins_issued','sys_coins_spent','sys_earnings_issued','sys_earnings_paid'))),
  CONSTRAINT no_overdraft CHECK (balance >= 0)
);
CREATE UNIQUE INDEX accounts_user_kind ON accounts (user_id, kind) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX accounts_system_kind ON accounts (kind) WHERE user_id IS NULL;
INSERT INTO accounts (kind) VALUES ('sys_coins_issued'),('sys_coins_spent'),('sys_earnings_issued'),('sys_earnings_paid');

CREATE TABLE ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('recharge','recharge_refund','gift','earning_release','host_reward','agency_commission',
    'withdrawal_reserve','withdrawal_paid','withdrawal_restore','seller_stock','seller_sale','membership','item_purchase',
    'game_reward','event_reward','promotion','adjustment','reversal')),
  -- The business event that caused it. Unique, so the same event can never be posted twice.
  reference text NOT NULL UNIQUE,
  reverses uuid UNIQUE REFERENCES ledger_transactions,
  admin_id uuid REFERENCES admin_accounts,
  reason text,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT adjustment_is_explained CHECK (type <> 'adjustment' OR (admin_id IS NOT NULL AND char_length(reason) >= 5))
);
CREATE INDEX ledger_transactions_type_idx ON ledger_transactions (type, created_at DESC);
CREATE INDEX ledger_transactions_at_idx ON ledger_transactions (created_at DESC);

CREATE TABLE ledger_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES ledger_transactions,
  account_id uuid NOT NULL REFERENCES accounts,
  amount bigint NOT NULL CHECK (amount <> 0),
  balance_after bigint, -- NULL for platform accounts
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_account_idx ON ledger_entries (account_id, id DESC);
CREATE INDEX ledger_entries_tx_idx ON ledger_entries (transaction_id);

-- Writing an entry is the only way a balance changes.
CREATE FUNCTION apply_ledger_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE is_user boolean;
BEGIN
  SELECT user_id IS NOT NULL INTO is_user FROM accounts WHERE id = NEW.account_id;
  NEW.balance_after := NULL;
  IF is_user THEN
    UPDATE accounts SET balance = balance + NEW.amount WHERE id = NEW.account_id RETURNING balance INTO NEW.balance_after;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_entries_apply BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION apply_ledger_entry();

CREATE FUNCTION guard_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.balance <> 0 THEN RAISE EXCEPTION 'accounts start empty' USING ERRCODE = 'restrict_violation'; END IF;
  ELSIF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.kind <> OLD.kind THEN
    RAISE EXCEPTION 'an account cannot change owner or kind' USING ERRCODE = 'restrict_violation';
  -- Depth 2 means this update was made by the ledger trigger, not by a direct statement.
  ELSIF NEW.balance <> OLD.balance AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'balances change only through ledger entries' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounts_guard BEFORE INSERT OR UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION guard_account();
CREATE TRIGGER accounts_no_delete BEFORE DELETE ON accounts FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE FUNCTION check_ledger_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tx uuid := CASE TG_TABLE_NAME WHEN 'ledger_entries' THEN (to_jsonb(NEW)->>'transaction_id')::uuid ELSE (to_jsonb(NEW)->>'id')::uuid END;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ledger_entries WHERE transaction_id = tx)
     OR EXISTS (SELECT 1 FROM ledger_entries e JOIN accounts a ON a.id = e.account_id
                WHERE e.transaction_id = tx GROUP BY a.unit HAVING sum(e.amount) <> 0) THEN
    RAISE EXCEPTION 'ledger transaction % is not balanced', tx USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_ledger_balanced();
CREATE CONSTRAINT TRIGGER ledger_transactions_balanced AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_ledger_balanced();

CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER ledger_transactions_immutable BEFORE UPDATE OR DELETE ON ledger_transactions FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER ledger_transactions_no_truncate BEFORE TRUNCATE ON ledger_transactions FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

CREATE VIEW ledger_lines AS
  SELECT e.id, e.transaction_id, e.account_id, a.user_id, a.kind, a.unit, e.amount, e.balance_after,
         t.type, t.reference, t.reason, t.admin_id, e.created_at
  FROM ledger_entries e JOIN accounts a ON a.id = e.account_id JOIN ledger_transactions t ON t.id = e.transaction_id;
CREATE VIEW coin_ledger AS SELECT * FROM ledger_lines WHERE unit = 'coin';
CREATE VIEW earnings_ledger AS SELECT * FROM ledger_lines WHERE unit = 'earning';

-- First result of each money request, so a repeated tap or network retry is harmless.
CREATE TABLE idempotency_keys (
  actor text NOT NULL,
  key text NOT NULL,
  operation text NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor, key)
);

CREATE TABLE recharge_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  coins bigint NOT NULL CHECK (coins > 0),
  bonus_coins bigint NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  price_paisa bigint NOT NULL CHECK (price_paisa > 0),
  active boolean NOT NULL DEFAULT true,
  available_from timestamptz,
  available_until timestamptz,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (available_until IS NULL OR available_from IS NULL OR available_until > available_from)
);
CREATE TRIGGER recharge_packages_touch BEFORE UPDATE ON recharge_packages FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE payment_methods (
  key text PRIMARY KEY,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  instructions text NOT NULL DEFAULT ''
);

-- Price and coins are copied, so a later package change never alters an existing order.
CREATE TABLE recharge_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  package_id uuid REFERENCES recharge_packages ON DELETE SET NULL,
  coins bigint NOT NULL CHECK (coins > 0),
  bonus_coins bigint NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  price_paisa bigint NOT NULL CHECK (price_paisa > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','under_review','paid','rejected','expired','refunded')),
  ledger_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coins_need_payment CHECK ((status IN ('paid','refunded')) = (ledger_transaction_id IS NOT NULL))
);
CREATE INDEX recharge_orders_user_idx ON recharge_orders (user_id, created_at DESC);
CREATE INDEX recharge_orders_status_idx ON recharge_orders (status, created_at);
CREATE TRIGGER recharge_orders_touch BEFORE UPDATE ON recharge_orders FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES recharge_orders,
  method text NOT NULL REFERENCES payment_methods,
  provider_reference text,
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  receipt_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected','refunded')),
  reviewed_by uuid REFERENCES admin_accounts,
  reviewed_at timestamptz,
  review_note text,
  raw jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- A payment reference can credit coins once, whoever submits it.
CREATE UNIQUE INDEX payments_reference_once ON payments (method, provider_reference) WHERE status IN ('verified','refunded');
CREATE UNIQUE INDEX payments_order_once ON payments (order_id) WHERE status IN ('verified','refunded');
CREATE INDEX payments_order_idx ON payments (order_id);
CREATE INDEX payments_status_idx ON payments (status, created_at);

CREATE TABLE sellers (
  user_id uuid PRIMARY KEY REFERENCES users,
  seller_code text UNIQUE,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','approved','rejected','suspended')),
  business_name text NOT NULL DEFAULT '',
  contact text NOT NULL DEFAULT '',
  commission_bps int NOT NULL DEFAULT 0 CHECK (commission_bps BETWEEN 0 AND 5000),
  daily_sale_limit bigint CHECK (daily_sale_limit > 0),
  can_pay_withdrawals boolean NOT NULL DEFAULT false,
  decided_by uuid REFERENCES admin_accounts,
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sellers_status_idx ON sellers (status);
CREATE TRIGGER sellers_touch BEFORE UPDATE ON sellers FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE seller_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  buyer_id uuid REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('stock_in','stock_out','sale')),
  coins bigint NOT NULL CHECK (coins > 0),
  price_paisa bigint CHECK (price_paisa >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','disputed','reversed')),
  ledger_transaction_id uuid NOT NULL UNIQUE REFERENCES ledger_transactions,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'sale') = (buyer_id IS NOT NULL)),
  CHECK (buyer_id <> seller_id)
);
CREATE INDEX seller_transactions_seller_idx ON seller_transactions (seller_id, created_at DESC);
CREATE INDEX seller_transactions_buyer_idx ON seller_transactions (buyer_id, created_at DESC);

CREATE TABLE withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  channel text NOT NULL CHECK (channel IN ('seller','official')),
  seller_id uuid REFERENCES sellers,
  earnings bigint NOT NULL CHECK (earnings > 0),
  -- Rate and value at the moment of the request.
  earnings_per_usd bigint NOT NULL CHECK (earnings_per_usd > 0),
  usd_cents bigint NOT NULL CHECK (usd_cents > 0),
  payout_method text NOT NULL,
  payout_account text NOT NULL,
  payout_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','under_review','approved','processing','completed','rejected','cancelled')),
  reserve_transaction_id uuid NOT NULL UNIQUE REFERENCES ledger_transactions,
  settle_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  payment_reference text,
  proof_url text,
  decision_reason text,
  due_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((channel = 'seller') = (seller_id IS NOT NULL)),
  CHECK (seller_id <> user_id),
  CHECK (status <> 'rejected' OR decision_reason IS NOT NULL),
  CHECK (status <> 'completed' OR payment_reference IS NOT NULL),
  CONSTRAINT settled_when_final CHECK ((status IN ('completed','rejected','cancelled')) = (settle_transaction_id IS NOT NULL))
);
-- One open request per person at a time.
CREATE UNIQUE INDEX withdrawals_one_open ON withdrawals (user_id) WHERE status IN ('pending','under_review','approved','processing');
CREATE UNIQUE INDEX withdrawals_reference_once ON withdrawals (payout_method, payment_reference) WHERE payment_reference IS NOT NULL;
CREATE INDEX withdrawals_status_idx ON withdrawals (status, created_at);
CREATE INDEX withdrawals_seller_idx ON withdrawals (seller_id, status);
CREATE TRIGGER withdrawals_touch BEFORE UPDATE ON withdrawals FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE withdrawal_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  withdrawal_id uuid NOT NULL REFERENCES withdrawals,
  from_status text,
  to_status text NOT NULL,
  admin_id uuid REFERENCES admin_accounts,
  user_id uuid REFERENCES users,
  note text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX withdrawal_events_idx ON withdrawal_events (withdrawal_id, id);
CREATE TRIGGER withdrawal_events_immutable BEFORE UPDATE OR DELETE ON withdrawal_events FOR EACH ROW EXECUTE FUNCTION forbid_change();
