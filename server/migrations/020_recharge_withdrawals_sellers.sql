-- Coin purchases reviewed by hand, withdrawals through two channels, and the coin seller network.

-- Payment screenshots and payout proofs. Private: only the uploader's order and authorised administrators reach them.
CREATE TABLE private_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('receipt','payout_proof')),
  user_id uuid REFERENCES users,
  admin_id uuid REFERENCES admin_accounts,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 2097152),
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((user_id IS NULL) <> (admin_id IS NULL))
);
CREATE INDEX private_files_sha_idx ON private_files (sha256);
CREATE INDEX private_files_created_idx ON private_files (created_at);

ALTER TABLE recharge_orders
  ADD COLUMN expires_at timestamptz NOT NULL DEFAULT now() + interval '72 hours',
  ADD COLUMN refund_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  ADD COLUMN refund_reference text,
  ADD CONSTRAINT refund_is_recorded CHECK ((status = 'refunded') = (refund_transaction_id IS NOT NULL AND refund_reference IS NOT NULL));
ALTER TABLE payments
  ADD COLUMN receipt_file_id uuid UNIQUE REFERENCES private_files,
  -- Large orders: the first of two administrators.
  ADD COLUMN first_approved_by uuid REFERENCES admin_accounts,
  ADD COLUMN first_approved_at timestamptz,
  ADD CONSTRAINT two_people_approve CHECK (status <> 'verified' OR first_approved_by IS NULL OR first_approved_by <> reviewed_by);
CREATE INDEX payments_provider_reference_idx ON payments (provider_reference);
CREATE UNIQUE INDEX payments_one_pending ON payments (order_id) WHERE status = 'pending';

CREATE SEQUENCE seller_code_seq START 1001;
ALTER TABLE sellers ADD COLUMN payout_commission_bps int NOT NULL DEFAULT 0 CHECK (payout_commission_bps BETWEEN 0 AND 5000);
COMMENT ON COLUMN sellers.commission_bps IS 'Extra coins added to stock the seller buys, in hundredths of a percent';
COMMENT ON COLUMN sellers.payout_commission_bps IS 'Added to what the platform owes the seller for each withdrawal they pay out';

ALTER TABLE seller_transactions
  ADD COLUMN commission_coins bigint NOT NULL DEFAULT 0 CHECK (commission_coins >= 0), -- included in coins
  ADD COLUMN payment_reference text,
  ADD COLUMN note text,
  ADD COLUMN admin_id uuid REFERENCES admin_accounts,
  ADD COLUMN approval_id uuid UNIQUE REFERENCES approval_requests,
  ADD COLUMN reverse_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  ADD CONSTRAINT commission_within_coins CHECK (commission_coins < coins),
  ADD CONSTRAINT stock_is_explained CHECK (kind = 'sale' OR (admin_id IS NOT NULL AND note IS NOT NULL)),
  ADD CONSTRAINT stock_in_is_paid CHECK (kind <> 'stock_in' OR (payment_reference IS NOT NULL AND price_paisa IS NOT NULL)),
  ADD CONSTRAINT reversal_is_recorded CHECK ((status = 'reversed') = (reverse_transaction_id IS NOT NULL));
-- One payment buys stock once.
CREATE UNIQUE INDEX seller_stock_payment_once ON seller_transactions (payment_reference) WHERE kind = 'stock_in';

-- Paying sellers back for the withdrawals they paid out.
CREATE TABLE seller_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  withdrawals int NOT NULL CHECK (withdrawals > 0),
  usd_cents bigint NOT NULL CHECK (usd_cents > 0),
  commission_cents bigint NOT NULL CHECK (commission_cents >= 0),
  paid_paisa bigint NOT NULL CHECK (paid_paisa > 0),
  payment_reference text NOT NULL UNIQUE,
  note text NOT NULL,
  admin_id uuid NOT NULL REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seller_settlements_idx ON seller_settlements (seller_id, created_at DESC);
CREATE TRIGGER seller_settlements_immutable BEFORE UPDATE OR DELETE ON seller_settlements FOR EACH ROW EXECUTE FUNCTION forbid_change();

ALTER TABLE withdrawals
  -- Decided when requested: large amounts need two administrators.
  ADD COLUMN large boolean NOT NULL DEFAULT false,
  ADD COLUMN approved_by uuid REFERENCES admin_accounts,
  -- What was really sent, in PKR, and when the payer said so.
  ADD COLUMN paid_paisa bigint CHECK (paid_paisa > 0),
  ADD COLUMN paid_at timestamptz,
  ADD COLUMN proof_file_id uuid UNIQUE REFERENCES private_files,
  ADD COLUMN seller_commission_cents bigint NOT NULL DEFAULT 0 CHECK (seller_commission_cents >= 0),
  ADD COLUMN settlement_id uuid REFERENCES seller_settlements,
  ADD CONSTRAINT settle_only_seller_payouts CHECK (settlement_id IS NULL OR (channel = 'seller' AND status = 'completed')),
  ADD CONSTRAINT completed_has_amount CHECK (status <> 'completed' OR (paid_paisa IS NOT NULL AND paid_at IS NOT NULL));
CREATE INDEX withdrawals_account_idx ON withdrawals (payout_account);
CREATE INDEX withdrawals_unsettled_idx ON withdrawals (seller_id) WHERE channel = 'seller' AND status = 'completed' AND settlement_id IS NULL;

-- A finished withdrawal never changes again, except that a seller payout can be marked settled once.
CREATE FUNCTION guard_withdrawal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.earnings <> OLD.earnings OR NEW.usd_cents <> OLD.usd_cents OR NEW.reserve_transaction_id <> OLD.reserve_transaction_id THEN
    RAISE EXCEPTION 'the amount of a withdrawal cannot change' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status IN ('completed','rejected','cancelled')
     AND (NEW.status <> OLD.status OR NEW.settle_transaction_id <> OLD.settle_transaction_id OR (OLD.settlement_id IS NOT NULL AND NEW.settlement_id IS DISTINCT FROM OLD.settlement_id)) THEN
    RAISE EXCEPTION 'this withdrawal is finished' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER withdrawals_guard BEFORE UPDATE ON withdrawals FOR EACH ROW EXECUTE FUNCTION guard_withdrawal();

CREATE TABLE seller_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES sellers,
  user_id uuid NOT NULL REFERENCES users,
  transaction_id uuid REFERENCES seller_transactions,
  withdrawal_id uuid REFERENCES withdrawals,
  description text NOT NULL CHECK (char_length(description) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolution text,
  decided_by uuid REFERENCES admin_accounts,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (transaction_id IS NULL OR withdrawal_id IS NULL),
  CHECK (user_id <> seller_id),
  CHECK ((status = 'open') = (decided_by IS NULL)),
  CHECK ((status = 'open') = (resolution IS NULL))
);
CREATE INDEX seller_complaints_idx ON seller_complaints (status, created_at);
CREATE INDEX seller_complaints_seller_idx ON seller_complaints (seller_id, created_at DESC);
CREATE UNIQUE INDEX seller_complaints_tx_once ON seller_complaints (transaction_id) WHERE status = 'open';
CREATE UNIQUE INDEX seller_complaints_withdrawal_once ON seller_complaints (withdrawal_id) WHERE status = 'open';

INSERT INTO app_settings (key, value, description) VALUES
 ('recharge_dual_approval_coins', '50000000', 'Recharges of this many coins for one person in 24 hours need a second administrator'),
 ('withdrawal_dual_approval_cents', '10000', 'Withdrawals of this many US cents by one person in 24 hours need two administrators');
