-- First prices and benefits of the levels, asked for by the owner; the panel changes them. The measure is the coin rate
-- of 1,000,000 coins for PKR 300. A level the owner has already priced or opened is left alone.
WITH p(level, vip, svip) AS (VALUES
  (1, 500000::bigint, 50000000::bigint), (2, 1000000, 65000000), (3, 2000000, 85000000), (4, 3500000, 110000000), (5, 5000000, 140000000),
  (6, 8000000, 180000000), (7, 12000000, 230000000), (8, 18000000, 300000000), (9, 25000000, 400000000), (10, 35000000, 500000000)),
v AS (UPDATE vip_levels l SET price_coins = p.vip, renewal_price_coins = p.vip * 8 / 10, duration_days = 30, renewal_grace_days = 3, enabled = true,
  privileges = jsonb_build_object('goldName', true, 'listFirst', p.level >= 3, 'enterFullRooms', p.level >= 5, 'extraModerators', greatest(0, p.level - 5))
  FROM p WHERE p.level = l.level AND l.price_coins IS NULL AND NOT l.enabled)
UPDATE svip_levels l SET price_coins = p.svip, renewal_price_coins = p.svip * 8 / 10, duration_days = 30, renewal_grace_days = 3, enabled = true,
  privileges = jsonb_build_object('goldName', true, 'listFirst', true, 'enterFullRooms', true, 'extraModerators', p.level + 5,
    'invisibleEntry', p.level >= 3, 'kickProtection', p.level >= 5, 'globalEntryBanner', p.level >= 8)
  FROM p WHERE p.level = l.level AND l.price_coins IS NULL AND NOT l.enabled;
