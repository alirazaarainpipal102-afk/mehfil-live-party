-- Hosts and agencies: applications, invitations, dated pay rules and commission, monthly payment.
-- The owner has not chosen any pay, target or commission yet, so nothing here assumes a number.

ALTER TABLE hosts
  ADD COLUMN about text NOT NULL DEFAULT '' CHECK (char_length(about) <= 500),
  ADD COLUMN applied_at timestamptz NOT NULL DEFAULT now(),
  -- First approval. Gifts received before it do not count as host work.
  ADD COLUMN approved_at timestamptz,
  ADD CONSTRAINT approved_host_has_date CHECK (status NOT IN ('approved','suspended') OR approved_at IS NOT NULL);

ALTER TABLE agencies
  ADD COLUMN contact text NOT NULL DEFAULT '' CHECK (char_length(contact) <= 100),
  ADD COLUMN applied_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN approved_at timestamptz,
  -- Replaced by agency_terms, which remembers from which month each commission applies.
  DROP COLUMN commission_bps,
  DROP COLUMN monthly_target,
  ADD CONSTRAINT approved_agency_has_code CHECK (status NOT IN ('approved','suspended') OR (code IS NOT NULL AND approved_at IS NOT NULL)),
  ADD CONSTRAINT agency_code_format CHECK (code ~ '^[A-Z0-9]{3,12}$');
CREATE SEQUENCE agency_code_seq START 1001;
-- A rejected application does not stop the same person from applying again.
CREATE UNIQUE INDEX agencies_one_per_owner ON agencies (owner_id) WHERE status <> 'rejected';

-- Commission and target in force from a month until a later row replaces them.
CREATE TABLE agency_terms (
  agency_id uuid NOT NULL REFERENCES agencies,
  effective_from date NOT NULL CHECK (extract(day FROM effective_from) = 1),
  -- Share of its hosts' gift earnings, in hundredths of a percent. Paid by the platform, never taken from the host.
  commission_bps int NOT NULL CHECK (commission_bps BETWEEN 0 AND 5000),
  -- Gift earnings all its hosts together should reach in a month. 0: no target.
  monthly_target bigint NOT NULL DEFAULT 0 CHECK (monthly_target >= 0),
  -- true: no commission in a month that misses the target.
  target_required boolean NOT NULL DEFAULT false,
  set_by uuid REFERENCES admin_accounts,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, effective_from),
  CHECK (NOT target_required OR monthly_target > 0)
);

CREATE UNIQUE INDEX agency_one_owner ON agency_members (agency_id) WHERE role = 'owner';
-- Who belonged to which agency and when, so a gift counts for the agency the host was in at that moment.
CREATE TABLE agency_membership_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users,
  agency_id uuid NOT NULL REFERENCES agencies,
  role text NOT NULL,
  joined_at timestamptz NOT NULL,
  left_at timestamptz,
  CHECK (left_at >= joined_at)
);
CREATE UNIQUE INDEX agency_history_one_open ON agency_membership_history (user_id) WHERE left_at IS NULL;
CREATE INDEX agency_history_agency_idx ON agency_membership_history (agency_id, joined_at);
CREATE FUNCTION record_agency_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE at timestamptz := clock_timestamp(); -- not now(): a transaction that began earlier may finish later
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.user_id, NEW.agency_id, NEW.role) = (OLD.user_id, OLD.agency_id, OLD.role) THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE agency_membership_history SET left_at = at WHERE user_id = OLD.user_id AND left_at IS NULL;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO agency_membership_history (user_id, agency_id, role, joined_at) VALUES (NEW.user_id, NEW.agency_id, NEW.role, at);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER agency_members_history AFTER INSERT OR UPDATE OR DELETE ON agency_members FOR EACH ROW EXECUTE FUNCTION record_agency_membership();

-- A deleted account stops working as a host or agency, and what it wrote about itself is removed.
CREATE FUNCTION end_partner_work() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM agency_members WHERE user_id = NEW.id AND role <> 'owner';
  UPDATE hosts SET about = '', status = CASE status WHEN 'approved' THEN 'suspended' WHEN 'applied' THEN 'rejected' ELSE status END, decision_reason = 'account deleted' WHERE user_id = NEW.id;
  UPDATE agencies SET contact = '', status = CASE status WHEN 'approved' THEN 'suspended' WHEN 'applied' THEN 'rejected' ELSE status END, decision_reason = 'the owner deleted their account' WHERE owner_id = NEW.id;
  UPDATE agency_requests SET status = 'cancelled', decided_at = now() WHERE user_id = NEW.id AND status = 'pending';
  RETURN NULL;
END $$;
CREATE TRIGGER users_end_partner_work AFTER UPDATE OF status ON users FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status <> 'deleted') EXECUTE FUNCTION end_partner_work();

-- An agency asks a host to join, or a host asks an agency. The other side accepts.
CREATE TABLE agency_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES agencies,
  user_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('invitation','request')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX agency_requests_one_open ON agency_requests (agency_id, user_id) WHERE status = 'pending';
CREATE INDEX agency_requests_user_idx ON agency_requests (user_id) WHERE status = 'pending';

-- Pay rules. A rule is never edited: it ends, and a new one starts from a month. Hosts can always see
-- the rules of the month they are working in, and an old month is always calculated with its own rules.
DROP TABLE host_earnings;
ALTER TABLE compensation_rules
  DROP COLUMN active,
  ADD COLUMN description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  ADD COLUMN effective_from date NOT NULL CHECK (extract(day FROM effective_from) = 1),
  -- First month in which it no longer applies.
  ADD COLUMN effective_until date CHECK (extract(day FROM effective_until) = 1),
  ADD COLUMN created_by uuid REFERENCES admin_accounts,
  ADD CONSTRAINT rule_has_a_condition CHECK (min_minutes > 0 OR min_gift_earnings > 0),
  ADD CONSTRAINT rule_has_a_reward CHECK (reward_earnings > 0),
  ADD CONSTRAINT rule_period CHECK (effective_until >= effective_from);

-- One closing per calendar month (Pakistan time).
CREATE TABLE payroll_months (
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  -- Last administrator who changed what will be paid. Large months must be paid by someone else.
  prepared_by uuid NOT NULL REFERENCES admin_accounts,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  first_paid_at timestamptz
);
-- One line per host reward or agency commission.
CREATE TABLE payroll_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date NOT NULL REFERENCES payroll_months,
  host_id uuid REFERENCES hosts,
  agency_id uuid REFERENCES agencies,
  minutes int NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  gift_earnings bigint NOT NULL CHECK (gift_earnings >= 0),
  -- Hosts: the rule that was met.
  rule_id uuid REFERENCES compensation_rules,
  -- Agencies: the terms used.
  commission_bps int,
  monthly_target bigint,
  target_required boolean,
  hosts_count int,
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','held','paid')),
  hold_reason text,
  -- Set when a person held it. Empty: held because the host or agency is blocked.
  held_by uuid REFERENCES admin_accounts,
  paid_to uuid REFERENCES users,
  paid_by uuid REFERENCES admin_accounts,
  paid_at timestamptz,
  ledger_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  CHECK (num_nonnulls(host_id, agency_id) = 1),
  CHECK (status <> 'held' OR hold_reason IS NOT NULL),
  CONSTRAINT paid_line_has_ledger CHECK ((status = 'paid') = (ledger_transaction_id IS NOT NULL)),
  UNIQUE (month, host_id),
  UNIQUE (month, agency_id)
);
CREATE INDEX payroll_lines_host_idx ON payroll_lines (host_id, month DESC);
CREATE INDEX payroll_lines_agency_idx ON payroll_lines (agency_id, month DESC);
CREATE FUNCTION keep_paid_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'paid' THEN RAISE EXCEPTION 'a paid line is final' USING ERRCODE = 'restrict_violation'; END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER payroll_lines_keep_paid BEFORE UPDATE OR DELETE ON payroll_lines FOR EACH ROW EXECUTE FUNCTION keep_paid_line();

-- Time on a microphone per host and Pakistan calendar day, from approval on. Added up from the voice rooms'
-- own records, so it cannot be typed in by anyone.
DROP TABLE host_activity;
CREATE VIEW host_days AS
  SELECT s.user_id AS host_id, d::date AS day,
         sum(extract(epoch FROM least(s.ended_at, (d + interval '1 day') AT TIME ZONE 'Asia/Karachi') - greatest(s.started_at, h.approved_at, d AT TIME ZONE 'Asia/Karachi')))::bigint AS seconds
  FROM mic_sessions s JOIN hosts h ON h.user_id = s.user_id AND s.ended_at > h.approved_at,
    generate_series(date_trunc('day', greatest(s.started_at, h.approved_at) AT TIME ZONE 'Asia/Karachi'), s.ended_at AT TIME ZONE 'Asia/Karachi', interval '1 day') d
  GROUP BY 1, 2;

-- Gifts that count as host work, with the agency the host belonged to when each arrived.
CREATE VIEW host_gifts AS
  SELECT g.receiver_id AS host_id, g.receiver_earnings AS earnings, g.created_at,
         date_trunc('month', g.created_at AT TIME ZONE 'Asia/Karachi')::date AS month, m.agency_id
  FROM gift_transactions g JOIN hosts h ON h.user_id = g.receiver_id AND g.created_at >= h.approved_at
  LEFT JOIN agency_membership_history m ON m.user_id = g.receiver_id AND m.role = 'host' AND g.created_at >= m.joined_at AND (m.left_at IS NULL OR g.created_at < m.left_at)
  WHERE g.status = 'completed';

-- Finance pays the monthly closing, so it must be able to read it.
INSERT INTO admin_role_permissions VALUES ('finance_admin', 'hosts.read');
