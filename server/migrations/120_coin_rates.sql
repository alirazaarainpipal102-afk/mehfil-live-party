-- Three prices of coins, all in coins for PKR 1,000. Buying from the app is dearest; a seller buys at the
-- wholesale rate and sells at the seller rate, and the difference is the seller's profit.
INSERT INTO app_settings (key, value, description) VALUES
 ('official_coins_per_1000_pkr', '3333333', 'Coins for PKR 1,000 when bought in the app'),
 ('seller_coins_per_1000_pkr', '4166667', 'Coins for PKR 1,000 that a customer should get from a coin seller'),
 ('wholesale_coins_per_1000_pkr', '4583333', 'Coins for PKR 1,000 that a coin seller gets from the office');
