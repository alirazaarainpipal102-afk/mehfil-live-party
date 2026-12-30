-- Coins bought with Google Play. Google confirms each purchase to the server; no administrator reviews it.
ALTER TABLE recharge_packages ADD COLUMN play_product_id text UNIQUE CHECK (play_product_id ~ '^[a-z0-9][a-z0-9_.]{0,146}$');
COMMENT ON COLUMN recharge_packages.play_product_id IS 'The one-time product in Google Play Console that sells this package. Google charges the price set there.';

CREATE TABLE play_purchases (
  order_id uuid PRIMARY KEY REFERENCES recharge_orders,
  -- Google's own key for one purchase: it can add coins once, whoever sends it.
  purchase_token text NOT NULL UNIQUE,
  product_id text NOT NULL,
  test boolean NOT NULL DEFAULT false,
  -- Told to Google after the coins were added. Google refunds a purchase that is not confirmed within three days.
  consumed_at timestamptz,
  -- Refunded or charged back at Google.
  voided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX play_purchases_unconfirmed_idx ON play_purchases (created_at) WHERE consumed_at IS NULL;

-- When Google returns money for coins that were already spent, the missing coins stay owed.
ALTER TABLE recharge_orders
  ADD COLUMN refund_shortfall bigint NOT NULL DEFAULT 0 CHECK (refund_shortfall >= 0),
  DROP CONSTRAINT refund_is_recorded,
  ADD CONSTRAINT refund_is_recorded CHECK ((status = 'refunded') = (refund_reference IS NOT NULL AND (refund_transaction_id IS NOT NULL OR refund_shortfall > 0)));
CREATE INDEX recharge_orders_owed_idx ON recharge_orders (user_id) WHERE refund_shortfall > 0;
