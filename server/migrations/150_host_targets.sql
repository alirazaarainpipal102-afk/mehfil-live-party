-- Daily and weekly host targets, the target an agency sets for its own hosts, and starting numbers for pay,
-- commission and targets. The owner asked for sensible defaults (30 December 2026); every one can be changed in the panel.

-- day and week rules pay a bonus every time they are met, month rules pay the salary. A week runs from Monday to
-- Sunday and counts for the month its Sunday is in.
ALTER TABLE compensation_rules ADD COLUMN period text NOT NULL DEFAULT 'month' CHECK (period IN ('day','week','month'));

-- What an agency asks of its hosts in a month, and the part of its own commission it gives to those who reach it.
-- In force from a month until a later row replaces it, so nobody's terms change in the middle of a month.
CREATE TABLE agency_host_plans (
  agency_id uuid NOT NULL REFERENCES agencies,
  effective_from date NOT NULL CHECK (extract(day FROM effective_from) = 1),
  min_minutes int NOT NULL CHECK (min_minutes BETWEEN 0 AND 44640),
  min_gift_earnings bigint NOT NULL CHECK (min_gift_earnings >= 0),
  -- Of the commission this host's gifts bring, in hundredths of a percent. Below 100%, so it can never cost more than the agency receives.
  share_bps int NOT NULL CHECK (share_bps BETWEEN 0 AND 9000),
  set_by uuid REFERENCES users,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, effective_from)
);

-- What the amount of a line is made of. Host: salary by rule_id + bonus + agency_bonus. Agency: commission - agency_bonus.
ALTER TABLE payroll_lines
  ADD COLUMN bonus bigint NOT NULL DEFAULT 0 CHECK (bonus >= 0),
  ADD COLUMN days_met int NOT NULL DEFAULT 0 CHECK (days_met >= 0),
  ADD COLUMN weeks_met int NOT NULL DEFAULT 0 CHECK (weeks_met >= 0),
  ADD COLUMN agency_bonus bigint NOT NULL DEFAULT 0 CHECK (agency_bonus >= 0);

INSERT INTO app_settings (key, value, description) VALUES
 ('agency_default_commission_bps', '1000', 'Commission of a new agency, in hundredths of a percent of its hosts'' gift earnings'),
 ('agency_default_target', '20000000', 'Monthly target of a new agency: gift earnings of all its hosts. Only shows progress'),
 ('host_default_target_minutes', '2400', 'Monthly target of a new host: minutes on the microphone. Only shows progress'),
 ('host_default_target_earnings', '10000000', 'Monthly target of a new host: gift earnings. Only shows progress');

-- Every rule asks for gift earnings as well as time: sitting alone on a microphone never pays. The rewards stay
-- between 5% and 20% of the gift earnings they ask for. Not added where an administrator has already set rules.
INSERT INTO compensation_rules (name, period, min_minutes, min_gift_earnings, reward_earnings, effective_from)
SELECT v.name, v.period, v.minutes, v.gifts, v.reward, date_trunc('month', now() AT TIME ZONE 'Asia/Karachi')::date
FROM (VALUES
  ('Daily 1',  'day',   120,     300000,    15000),
  ('Daily 2',  'day',   180,    1000000,    60000),
  ('Weekly 1', 'week',  600,    2000000,   100000),
  ('Weekly 2', 'week',  900,    7000000,   400000),
  ('Starter',  'month', 1200,   2000000,   200000),
  ('Bronze',   'month', 2400,  10000000,  1200000),
  ('Silver',   'month', 3600,  30000000,  4500000),
  ('Gold',     'month', 4800, 100000000, 18000000),
  ('Diamond',  'month', 6000, 300000000, 60000000)
) v(name, period, minutes, gifts, reward)
WHERE NOT EXISTS (SELECT 1 FROM compensation_rules);
