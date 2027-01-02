-- The gift drawer: Prime Set, combos, the banner in every room, and the lucky and Golden Glory rankings.

UPDATE gift_categories SET sort_order = 14 WHERE key = 'golden_glory';
INSERT INTO gift_categories (key, name, name_ur, sort_order) VALUES ('prime', 'Prime Set', 'پرائم سیٹ', 13);
INSERT INTO gifts (code, name, name_ur, category, price_coins, animation_ms, sort_order) VALUES
 ('prime_ring','Prime Ring','پرائم انگوٹھی','prime',300000,6000,1),
 ('prime_swans','Prime Swans','پرائم ہنس','prime',500000,6000,2),
 ('prime_butterfly','Prime Butterfly','پرائم تتلی','prime',800000,6000,3),
 ('prime_horse','Prime Horse','پرائم گھوڑا','prime',1000000,6000,4),
 ('prime_car','Prime Sports Car','پرائم اسپورٹس کار','prime',1500000,6000,5),
 ('prime_yacht','Prime Yacht','پرائم یاٹ','prime',2000000,6000,6),
 ('prime_jet','Prime Jet','پرائم جہاز','prime',3000000,6000,7),
 ('prime_phoenix','Prime Phoenix','پرائم ققنس','prime',4000000,6000,8);
-- Golden Glory plays longest.
UPDATE gifts SET animation_ms = 9000 WHERE golden_glory_position IS NOT NULL AND animation_url = '' AND animation_ms = 6000;

-- The same gift again to the same person within ten seconds: 1, 2, 3 ...
ALTER TABLE gift_transactions ADD COLUMN combo int NOT NULL DEFAULT 1 CHECK (combo >= 1);

INSERT INTO app_settings (key, value, description) VALUES ('gift_banner_min_coins', '5000000', 'A gift worth at least this many coins is announced in every room');

-- Badges the server itself gives.
CREATE TABLE builtin_badges (
  key text PRIMARY KEY CHECK (key IN ('prime','lucky_champion')),
  badge_id uuid NOT NULL UNIQUE REFERENCES badges
);
WITH b AS (INSERT INTO badges (name, eligibility) VALUES ('Prime', 'event'), ('Lucky Champion', 'event') RETURNING id, name)
INSERT INTO builtin_badges SELECT CASE name WHEN 'Prime' THEN 'prime' ELSE 'lucky_champion' END, id FROM b;

ALTER TABLE events DROP CONSTRAINT events_board_check, ADD CONSTRAINT events_board_check CHECK (board IN ('givers','receivers','rooms','hosts','families','agencies','players','lucky','golden_glory'));
-- The daily lucky ranking gives badges to its first three. It is an ordinary daily event, so the panel can end it.
INSERT INTO events (title, title_ur, description, description_ur, kind, board, starts_at, ends_at, eligibility, rewards, status, repeats, published_at)
SELECT 'Lucky Champion of the day', 'آج کا لکی چیمپئن', 'The three people with the most lucky points today get the Lucky Champion badge. At least 100 points are needed.', 'آج سب سے زیادہ لکی پوائنٹس والے تین لوگوں کو لکی چیمپئن بیج ملتا ہے۔ کم از کم 100 پوائنٹس چاہئیں۔', 'daily', 'lucky',
  d AT TIME ZONE 'Asia/Karachi', (d + interval '1 day') AT TIME ZONE 'Asia/Karachi', '{"categories": [], "minAccountDays": 0, "minScore": 100}',
  jsonb_build_array(jsonb_build_object('from', 1, 'to', 1, 'kind', 'badges', 'itemId', badge_id, 'days', 3), jsonb_build_object('from', 2, 'to', 3, 'kind', 'badges', 'itemId', badge_id, 'days', 1)), 'published', true, now()
FROM builtin_badges, LATERAL (SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AS d) x WHERE key = 'lucky_champion';
