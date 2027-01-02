-- Two ways to withdraw: the office (checked first, 2 to 3 days) or a coin seller (at once, in money or in coins from the seller's own stock).
UPDATE app_settings SET value = '72' WHERE key = 'official_withdrawal_hours' AND value = '36';

-- What the customer was promised, when they asked the seller for coins instead of money.
ALTER TABLE withdrawals ADD COLUMN payout_coins bigint CHECK (payout_coins > 0),
  ADD CONSTRAINT coins_only_from_sellers CHECK ((payout_method = 'coins') = (payout_coins IS NOT NULL) AND (payout_coins IS NULL OR channel = 'seller'));
