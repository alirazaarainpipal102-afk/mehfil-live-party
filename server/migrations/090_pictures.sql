-- Pictures people choose for their profile and their room. Everybody can see them, so each has an address of its own that cannot be guessed.
CREATE TABLE pictures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 3145728),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pictures_user_idx ON pictures (user_id, created_at DESC);
ALTER TABLE profiles ADD COLUMN cover_url text NOT NULL DEFAULT '';
-- What the people on the microphones received since the room opened.
CREATE INDEX gift_tx_room_receiver_idx ON gift_transactions (room_id, receiver_id, created_at DESC) WHERE status = 'completed';
