-- More gifts, lucky gifts and the gift totals of a room.

UPDATE gift_categories SET sort_order = sort_order + 1 WHERE sort_order >= 2;
INSERT INTO gift_categories (key, name, name_ur, sort_order) VALUES ('lucky', 'Lucky', 'لکی', 2);
INSERT INTO gifts (code, name, name_ur, category, price_coins, animation_ms, sort_order) VALUES
 ('chocolate','Chocolate','چاکلیٹ','normal',3000,2000,2),
 ('samosa','Samosa','سموسہ','normal',5000,2000,3),
 ('mango','Mango','آم','normal',20000,2000,4),
 ('biryani','Biryani','بریانی','normal',30000,2000,5),
 ('love_letter','Love Letter','محبت کا خط','love',15000,2000,2),
 ('ring','Diamond Ring','ہیرے کی انگوٹھی','love',300000,2000,3),
 ('swans','Swan Pair','ہنسوں کا جوڑا','love',2000000,4000,4),
 ('jasmine','Jasmine','چنبیلی','flowers',5000,2000,2),
 ('tulip','Tulip','ٹیولپ','flowers',8000,2000,3),
 ('sunflower','Sunflower','سورج مکھی','flowers',15000,2000,4),
 ('bouquet','Bouquet','گلدستہ','flowers',80000,2000,5),
 ('lollipop','Lollipop','لالی پاپ','cute',4000,2000,1),
 ('teddy','Teddy Bear','ٹیڈی بیئر','cute',25000,2000,2),
 ('kitten','Kitten','بلی کا بچہ','cute',60000,2000,3),
 ('panda','Panda','پانڈا','cute',150000,2000,4),
 ('perfume','Perfume','عطر','luxury',200000,2000,2),
 ('watch','Gold Watch','سونے کی گھڑی','luxury',800000,2000,3),
 ('yacht','Yacht','یاٹ','luxury',6000000,4000,4),
 ('sceptre','Royal Sceptre','شاہی عصا','royal',700000,2000,2),
 ('throne','Throne','تخت','royal',3000000,4000,3),
 ('carriage','Royal Carriage','شاہی بگھی','royal',5000000,4000,4),
 ('rickshaw','Rickshaw','رکشہ','cars',40000,2000,2),
 ('heavy_bike','Heavy Bike','ہیوی بائیک','cars',600000,2000,3),
 ('sports_car','Sports Car','اسپورٹس کار','cars',2500000,4000,4),
 ('private_jet','Private Jet','نجی جہاز','cars',8000000,4000,5),
 ('butterfly','Butterfly','تتلی','animals',10000,2000,2),
 ('parrot','Parrot','طوطا','animals',70000,2000,3),
 ('peacock','Peacock','مور','animals',900000,2000,4),
 ('horse','White Horse','سفید گھوڑا','animals',1500000,4000,5),
 ('falcon','Falcon','شاہین','animals',3500000,4000,6),
 ('balloons','Balloons','غبارے','celebration',6000,2000,2),
 ('cake','Cake','کیک','celebration',50000,2000,3),
 ('dhol','Dhol','ڈھول','celebration',120000,2000,4),
 ('fireworks','Fireworks','آتش بازی','celebration',1200000,4000,5),
 ('moon','Moon and Star','چاند ستارہ','special',250000,2000,1),
 ('rocket','Rocket','راکٹ','special',4500000,4000,2),
 ('lucky_clover','Lucky Clover','لکی پتا','lucky',1000,2000,1),
 ('lucky_coin','Lucky Coin','لکی سکہ','lucky',5000,2000,2),
 ('lucky_box','Lucky Box','لکی ڈبہ','lucky',20000,2000,3),
 ('lucky_wheel','Lucky Wheel','لکی پہیہ','lucky',50000,2000,4),
 ('lucky_lamp','Lucky Lamp','لکی چراغ','lucky',100000,2000,5),
 ('lucky_diamond','Lucky Diamond','لکی ہیرا','lucky',500000,2000,6);
UPDATE gifts g SET name_ur = n.ur FROM (VALUES ('Golden Rose','سنہرا گلاب'),('Golden Lantern','سنہری فانوس'),('Golden Falcon','سنہرا شاہین'),('Golden Crown','سنہرا تاج'),('Golden Peacock','سنہرا مور'),
  ('Golden Chariot','سنہرا رتھ'),('Golden Lion','سنہرا شیر'),('Golden Ship','سنہرا جہاز'),('Golden Palace','سنہرا محل'),('Golden Throne','سنہرا تخت')) AS n(name, ur)
  WHERE g.golden_glory_position IS NOT NULL AND g.name = n.name AND g.name_ur = '';

-- ---- Lucky gifts
-- A lucky gift is an ordinary gift for the person who receives it. The sender also gets lucky points: price / 1000 times a drawn
-- multiplier. Points have no value in money, cannot be spent, sent or exchanged, and only open badges and frames.
INSERT INTO app_settings (key, value, description) VALUES ('lucky_gifts_enabled', 'true', 'Lucky gifts can be sent');

-- The chances, shown to everybody as weight / sum of all weights.
CREATE TABLE lucky_odds (
  multiplier int PRIMARY KEY CHECK (multiplier BETWEEN 1 AND 1000),
  weight int NOT NULL CHECK (weight BETWEEN 1 AND 1000000)
);
INSERT INTO lucky_odds VALUES (1, 7000), (2, 2000), (5, 700), (10, 250), (50, 45), (500, 5);

CREATE TABLE lucky_draws (
  gift_transaction_id uuid PRIMARY KEY REFERENCES gift_transactions,
  user_id uuid NOT NULL REFERENCES users,
  points bigint NOT NULL CHECK (points > 0),
  best int NOT NULL CHECK (best >= 1),
  -- What was drawn, and the chances at that moment: {"hits": [{"multiplier", "count"}], "odds": [{"multiplier", "weight"}]}.
  detail jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lucky_draws_user_idx ON lucky_draws (user_id, created_at DESC);
CREATE INDEX lucky_draws_big_idx ON lucky_draws (created_at DESC) WHERE best >= 50;
CREATE TRIGGER lucky_draws_immutable BEFORE UPDATE OR DELETE ON lucky_draws FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Points from gifts that were not reversed.
CREATE TABLE lucky_points (
  user_id uuid PRIMARY KEY REFERENCES users,
  points bigint NOT NULL CHECK (points >= 0)
);

CREATE TABLE lucky_milestones (
  points bigint PRIMARY KEY CHECK (points > 0),
  frame_id uuid UNIQUE REFERENCES frames,
  badge_id uuid UNIQUE REFERENCES badges,
  CHECK (num_nonnulls(frame_id, badge_id) = 1)
);
WITH b AS (INSERT INTO badges (name, eligibility) VALUES ('Lucky Star', 'event'), ('Lucky Legend', 'event') RETURNING id, name),
     f AS (INSERT INTO frames (name, eligibility) VALUES ('Lucky Clover Frame', 'event'), ('Lucky Legend Frame', 'event') RETURNING id, name)
INSERT INTO lucky_milestones (points, badge_id, frame_id)
  SELECT CASE name WHEN 'Lucky Star' THEN 500 ELSE 50000 END, id, NULL::uuid FROM b
  UNION ALL SELECT CASE name WHEN 'Lucky Clover Frame' THEN 5000 ELSE 250000 END, NULL, id FROM f;

-- ---- Gift totals of a room, kept by the database itself from the gift transactions
CREATE TABLE room_gift_totals (
  room_id uuid PRIMARY KEY REFERENCES rooms ON DELETE CASCADE,
  coins bigint NOT NULL CHECK (coins >= 0)
);
-- Days are days in Pakistan.
CREATE TABLE room_gift_days (
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  day date NOT NULL,
  user_id uuid NOT NULL REFERENCES users,
  sent bigint NOT NULL DEFAULT 0 CHECK (sent >= 0),
  received bigint NOT NULL DEFAULT 0 CHECK (received >= 0),
  PRIMARY KEY (room_id, day, user_id)
);
INSERT INTO room_gift_totals SELECT room_id, sum(total_coins) FROM gift_transactions WHERE room_id IS NOT NULL AND status = 'completed' GROUP BY 1;
INSERT INTO room_gift_days SELECT t.room_id, (t.created_at AT TIME ZONE 'Asia/Karachi')::date, x.user_id, sum(x.sent), sum(x.received)
  FROM gift_transactions t, LATERAL (VALUES (t.sender_id, t.total_coins, 0::bigint), (t.receiver_id, 0, t.total_coins)) AS x(user_id, sent, received)
  WHERE t.room_id IS NOT NULL AND t.status = 'completed' GROUP BY 1, 2, 3;

CREATE FUNCTION count_room_gift() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  on_day date := (NEW.created_at AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- The row of the room comes first, so two gifts in one room wait here and never for each other.
    INSERT INTO room_gift_totals VALUES (NEW.room_id, NEW.total_coins) ON CONFLICT (room_id) DO UPDATE SET coins = room_gift_totals.coins + EXCLUDED.coins;
    INSERT INTO room_gift_days (room_id, day, user_id, sent, received) VALUES (NEW.room_id, on_day, NEW.sender_id, NEW.total_coins, 0), (NEW.room_id, on_day, NEW.receiver_id, 0, NEW.total_coins)
      ON CONFLICT (room_id, day, user_id) DO UPDATE SET sent = room_gift_days.sent + EXCLUDED.sent, received = room_gift_days.received + EXCLUDED.received;
  ELSE
    UPDATE room_gift_totals SET coins = coins - NEW.total_coins WHERE room_id = NEW.room_id;
    UPDATE room_gift_days SET sent = sent - CASE WHEN user_id = NEW.sender_id THEN NEW.total_coins ELSE 0 END, received = received - CASE WHEN user_id = NEW.receiver_id THEN NEW.total_coins ELSE 0 END
      WHERE room_id = NEW.room_id AND day = on_day AND user_id IN (NEW.sender_id, NEW.receiver_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER gift_transactions_room_count AFTER INSERT ON gift_transactions FOR EACH ROW WHEN (NEW.room_id IS NOT NULL AND NEW.status = 'completed') EXECUTE FUNCTION count_room_gift();
CREATE TRIGGER gift_transactions_room_uncount AFTER UPDATE OF status ON gift_transactions FOR EACH ROW WHEN (NEW.room_id IS NOT NULL AND OLD.status = 'completed' AND NEW.status = 'reversed') EXECUTE FUNCTION count_room_gift();
