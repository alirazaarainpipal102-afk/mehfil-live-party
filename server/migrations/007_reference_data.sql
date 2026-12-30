INSERT INTO app_settings (key, value, description) VALUES
 ('earnings_per_usd', '2000000', 'Eligible Earnings that equal 1 US dollar'),
 ('min_withdrawal_earnings', '2000000', 'Smallest withdrawal'),
 ('official_withdrawal_hours', '36', 'Longest expected processing time for an official withdrawal'),
 ('gift_receiver_share_bps', '5000', 'Share of a gift price the receiver earns, in hundredths of a percent'),
 ('dual_approval_threshold', '10000000', 'Adjustments of this many coins or earnings need a second administrator'),
 ('payments_enabled', 'false', 'Coin purchases are open'),
 ('withdrawals_enabled', 'false', 'Withdrawals are open'),
 ('seller_trading_enabled', 'false', 'Coin sellers may sell');

INSERT INTO recharge_packages (name, coins, price_paisa, sort_order) VALUES
 ('1 Million Coins', 1000000, 30000, 1), ('2 Million Coins', 2000000, 60000, 2),
 ('5 Million Coins', 5000000, 150000, 3), ('10 Million Coins', 10000000, 300000, 4), ('50 Million Coins', 50000000, 1500000, 5);
INSERT INTO payment_methods (key, name) VALUES ('jazzcash','JazzCash'),('easypaisa','Easypaisa'),('bank_transfer','Bank transfer'),('google_play','Google Play');

INSERT INTO seat_layouts (seats) VALUES (8),(12),(16),(32);

INSERT INTO gift_categories (key, name, name_ur, sort_order) VALUES
 ('normal','Normal','عام',1),('love','Love','محبت',2),('flowers','Flowers','پھول',3),('cute','Cute','پیارے',4),
 ('luxury','Luxury','پرتعیش',5),('royal','Royal','شاہی',6),('cars','Cars','گاڑیاں',7),('animals','Animals','جانور',8),
 ('celebration','Celebration','جشن',9),('special','Special','خاص',10),('event','Event','ایونٹ',11),('golden_glory','Golden Glory','گولڈن گلوری',12);
INSERT INTO gifts (code, name, name_ur, category, price_coins, sort_order) VALUES
 ('rose','Rose','گلاب','flowers',2000,1),('chai','Chai','چائے','normal',10000,1),('heart','Dil','دل','love',50000,1),
 ('lantern','Lantern','فانوس','celebration',100000,1),('crown','Crown','تاج','royal',500000,1),('car','Royal Car','شاہی گاڑی','cars',1000000,1),
 ('lion','Lion','شیر','animals',4000000,1),('palace','Sheesh Mahal','شیش محل','luxury',10000000,1);
INSERT INTO gifts (code, name, category, price_coins, animation_ms, sort_order, golden_glory_position)
 SELECT 'golden_glory_' || p, name, 'golden_glory', p * 5000000::bigint, 6000, p, p
 FROM unnest(ARRAY['Golden Rose','Golden Lantern','Golden Falcon','Golden Crown','Golden Peacock','Golden Chariot','Golden Lion','Golden Ship','Golden Palace','Golden Throne']) WITH ORDINALITY AS t(name, p);

-- Prices and requirements are the owner's decision, so every level starts disabled.
INSERT INTO vip_levels (level, name) SELECT n, 'VIP ' || n FROM generate_series(1,10) n;
INSERT INTO svip_levels (level, name) SELECT n, 'SVIP ' || n FROM generate_series(1,10) n;

INSERT INTO games (key, name) VALUES ('ludo','Ludo'),('trivia','Trivia'),('word','Word Games'),('mini','Mini Games'),('blind_box','Lucky Blind Box'),('weekly_room_rewards','Weekly Room Rewards');

INSERT INTO admin_permissions (key, description) VALUES
 ('dashboard.read','View platform statistics'),
 ('dashboard.finance','View money statistics and financial reports'),
 ('users.read','Search and view users'),
 ('users.phone','View and search phone numbers'),
 ('users.moderate','Warn, restrict, suspend, ban and lift'),
 ('users.verify','Verify accounts'),
 ('wallets.read','View balances and ledger history'),
 ('wallets.adjust','Request or make a balance adjustment'),
 ('wallets.approve','Approve another administrator''s financial action'),
 ('recharge.read','View recharge orders and payments'),
 ('recharge.review','Approve or reject payments'),
 ('recharge.configure','Manage packages and payment methods'),
 ('withdrawals.read','View withdrawals'),
 ('withdrawals.review','Approve, reject and complete withdrawals'),
 ('sellers.read','View coin sellers'),
 ('sellers.manage','Manage coin sellers and their stock'),
 ('rooms.read','View rooms'),
 ('rooms.manage','Create, change, lock and close rooms'),
 ('hosts.read','View hosts and agencies'),
 ('hosts.manage','Manage hosts, agencies, targets and commission'),
 ('content.read','View gifts, frames, banners and effects'),
 ('content.manage','Manage gifts, frames, banners and effects'),
 ('membership.manage','Manage VIP and SVIP levels'),
 ('golden_glory.read','Inspect Golden Glory collections'),
 ('inventory.read','Inspect user inventory'),
 ('games.manage','Manage games, questions, rewards and events'),
 ('families.manage','Manage families'),
 ('notifications.send','Send and schedule notifications'),
 ('reports.review','Review reports and close cases'),
 ('support.manage','Answer and assign support tickets'),
 ('audit.read','View the audit log'),
 ('settings.manage','Change platform settings'),
 ('admins.manage','Manage administrator accounts and roles');

INSERT INTO admin_roles (key, name, description) VALUES
 ('super_admin','Super Admin','Full platform control'),
 ('finance_admin','Finance Admin','Recharge, wallets, withdrawals and financial reports'),
 ('user_admin','User Management Admin','Verification, restrictions and account management'),
 ('room_admin','Room Management Admin','Rooms, microphones and moderation'),
 ('content_admin','Gift & Content Admin','Gifts, frames, banners, animations and decorations'),
 ('vip_admin','VIP/SVIP Admin','Membership levels and privileges'),
 ('agency_admin','Agency Admin','Hosts and agencies'),
 ('seller_admin','Seller Admin','Coin seller accounts and transactions'),
 ('game_admin','Game Admin','Games, rewards and competitions'),
 ('support_admin','Support Admin','Customer tickets and disputes'),
 ('moderator','Moderator','Reports, room moderation and user safety');

INSERT INTO admin_role_permissions
 SELECT 'super_admin', key FROM admin_permissions
 UNION ALL SELECT r, p FROM (VALUES
  ('finance_admin', ARRAY['dashboard.read','dashboard.finance','users.read','users.phone','wallets.read','wallets.adjust','wallets.approve','recharge.read','recharge.review','recharge.configure','withdrawals.read','withdrawals.review','sellers.read']),
  ('user_admin', ARRAY['dashboard.read','users.read','users.phone','users.moderate','users.verify','inventory.read','golden_glory.read','families.manage','reports.review']),
  ('room_admin', ARRAY['dashboard.read','users.read','rooms.read','rooms.manage','reports.review']),
  ('content_admin', ARRAY['dashboard.read','content.read','content.manage','golden_glory.read']),
  ('vip_admin', ARRAY['dashboard.read','users.read','content.read','membership.manage','inventory.read']),
  ('agency_admin', ARRAY['dashboard.read','users.read','hosts.read','hosts.manage']),
  ('seller_admin', ARRAY['dashboard.read','users.read','sellers.read','sellers.manage']),
  ('game_admin', ARRAY['dashboard.read','users.read','games.manage']),
  ('support_admin', ARRAY['dashboard.read','users.read','support.manage','recharge.read','withdrawals.read','reports.review']),
  ('moderator', ARRAY['dashboard.read','users.read','users.moderate','rooms.read','rooms.manage','reports.review'])
 ) AS m(r, ps), unnest(ps) p;
