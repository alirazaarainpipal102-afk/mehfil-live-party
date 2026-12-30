-- What one withdrawn US dollar is paid in Pakistan. Chosen by the owner on 30 December 2026: PKR 280.
INSERT INTO app_settings (key, value, description) VALUES ('paisa_per_usd', '28000', 'Paisa paid out for 1 US dollar of withdrawn earnings');

-- The amount owed in PKR is fixed when the withdrawal is requested, so a later rate change never alters it.
-- NULL only on withdrawals older than this rule.
ALTER TABLE withdrawals ADD COLUMN paisa_per_usd bigint CHECK (paisa_per_usd > 0), ADD COLUMN payout_paisa bigint CHECK (payout_paisa > 0),
  ADD CONSTRAINT payout_has_rate CHECK ((paisa_per_usd IS NULL) = (payout_paisa IS NULL)),
  ADD CONSTRAINT paid_what_was_owed CHECK (paid_paisa IS NULL OR payout_paisa IS NULL OR paid_paisa = payout_paisa);
