CREATE TABLE seat_layouts (
  seats int PRIMARY KEY CHECK (seats BETWEEN 1 AND 32),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id bigint GENERATED ALWAYS AS IDENTITY (START WITH 100001) UNIQUE,
  name citext NOT NULL UNIQUE,
  tag text NOT NULL CHECK (char_length(tag) BETWEEN 2 AND 6),
  notice text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '',
  owner_id uuid NOT NULL REFERENCES users,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX families_owner_idx ON families (owner_id);
CREATE TABLE family_members (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES families ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','elder','member')),
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX family_members_family_idx ON family_members (family_id);
CREATE UNIQUE INDEX family_one_owner ON family_members (family_id) WHERE role = 'owner';

CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id bigint GENERATED ALWAYS AS IDENTITY (START WITH 500001) UNIQUE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  category text NOT NULL DEFAULT 'friendship',
  owner_id uuid NOT NULL REFERENCES users,
  family_id uuid REFERENCES families ON DELETE SET NULL,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','password','invite')),
  password_hash text,
  cover_url text NOT NULL DEFAULT '',
  background_url text NOT NULL DEFAULT '',
  announcement text NOT NULL DEFAULT '' CHECK (char_length(announcement) <= 500),
  seat_count int NOT NULL DEFAULT 8 REFERENCES seat_layouts,
  seat_permission text NOT NULL DEFAULT 'open' CHECK (seat_permission IN ('open','request','moderators')),
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','live','locked','closed')),
  live_since timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((visibility = 'password') = (password_hash IS NOT NULL))
);
CREATE INDEX rooms_live_idx ON rooms (category, live_since DESC) WHERE status = 'live';
CREATE INDEX rooms_owner_idx ON rooms (owner_id);
CREATE TRIGGER rooms_touch BEFORE UPDATE ON rooms FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE room_members (
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','moderator','member')),
  invited boolean NOT NULL DEFAULT false,
  banned_until timestamptz,
  chat_muted_until timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX room_members_user_idx ON room_members (user_id);
CREATE UNIQUE INDEX room_one_owner ON room_members (room_id) WHERE role = 'owner';

-- Each stay in a room, for activity reports.
CREATE TABLE room_visits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz
);
CREATE UNIQUE INDEX room_visits_one_open ON room_visits (user_id) WHERE left_at IS NULL;
CREATE INDEX room_visits_room_idx ON room_visits (room_id, joined_at DESC);
CREATE INDEX room_visits_user_idx ON room_visits (user_id, joined_at DESC);

CREATE TABLE microphone_seats (
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  position int NOT NULL CHECK (position BETWEEN 1 AND 32),
  user_id uuid UNIQUE REFERENCES users ON DELETE SET NULL,
  taken_at timestamptz,
  locked boolean NOT NULL DEFAULT false,
  muted boolean NOT NULL DEFAULT false,
  PRIMARY KEY (room_id, position),
  CHECK (NOT (locked AND user_id IS NOT NULL))
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  last_message_at timestamptz,
  UNIQUE (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX conversations_b_idx ON conversations (user_b);

CREATE TABLE messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id uuid REFERENCES rooms ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations ON DELETE CASCADE,
  family_id uuid REFERENCES families ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text','image','voice','system')),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  media_url text,
  read_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(room_id, conversation_id, family_id) = 1)
);
CREATE INDEX messages_room_idx ON messages (room_id, id DESC) WHERE room_id IS NOT NULL;
CREATE INDEX messages_conversation_idx ON messages (conversation_id, id DESC) WHERE conversation_id IS NOT NULL;
CREATE INDEX messages_family_idx ON messages (family_id, id DESC) WHERE family_id IS NOT NULL;

CREATE TABLE friendships (
  requester_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendships_pair ON friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
CREATE INDEX friendships_addressee_idx ON friendships (addressee_id);
CREATE TABLE follows (
  follower_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  followed_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX follows_followed_idx ON follows (followed_id);
CREATE TABLE user_blocks (
  blocker_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE,
  name citext NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES users,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','approved','rejected','suspended')),
  commission_bps int NOT NULL DEFAULT 500 CHECK (commission_bps BETWEEN 0 AND 5000),
  monthly_target bigint NOT NULL DEFAULT 0 CHECK (monthly_target >= 0),
  decided_by uuid REFERENCES admin_accounts,
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agencies_owner_idx ON agencies (owner_id);
CREATE TRIGGER agencies_touch BEFORE UPDATE ON agencies FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TABLE agency_members (
  user_id uuid PRIMARY KEY REFERENCES users,
  agency_id uuid NOT NULL REFERENCES agencies,
  role text NOT NULL DEFAULT 'host' CHECK (role IN ('owner','manager','host')),
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_members_agency_idx ON agency_members (agency_id);

CREATE TABLE compensation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  min_minutes int NOT NULL CHECK (min_minutes >= 0),
  min_gift_earnings bigint NOT NULL CHECK (min_gift_earnings >= 0),
  reward_earnings bigint NOT NULL CHECK (reward_earnings >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hosts (
  user_id uuid PRIMARY KEY REFERENCES users,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','approved','rejected','suspended')),
  target_minutes int NOT NULL DEFAULT 0 CHECK (target_minutes >= 0),
  target_earnings bigint NOT NULL DEFAULT 0 CHECK (target_earnings >= 0),
  decided_by uuid REFERENCES admin_accounts,
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hosts_status_idx ON hosts (status);
CREATE TRIGGER hosts_touch BEFORE UPDATE ON hosts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TABLE host_activity (
  host_id uuid NOT NULL REFERENCES hosts,
  day date NOT NULL,
  minutes int NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 1440),
  PRIMARY KEY (host_id, day)
);
CREATE TABLE host_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES hosts,
  agency_id uuid REFERENCES agencies,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  rule_id uuid REFERENCES compensation_rules,
  minutes int NOT NULL,
  gift_earnings bigint NOT NULL,
  reward_earnings bigint NOT NULL,
  commission_earnings bigint NOT NULL DEFAULT 0,
  ledger_transaction_id uuid UNIQUE REFERENCES ledger_transactions,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (host_id, month)
);
