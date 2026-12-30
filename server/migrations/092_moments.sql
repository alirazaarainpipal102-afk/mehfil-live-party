-- Moments: short public posts with a picture, that people like and comment on.
CREATE TABLE moments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  picture_id uuid REFERENCES pictures ON DELETE SET NULL,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Removed ones stay for reports; nobody is shown them.
  removed_at timestamptz,
  removed_by uuid REFERENCES admin_accounts,
  UNIQUE (user_id, request_id)
);
CREATE INDEX moments_user_idx ON moments (user_id, id DESC) WHERE removed_at IS NULL;
CREATE INDEX moments_picture_idx ON moments (picture_id) WHERE picture_id IS NOT NULL;

CREATE TABLE moment_likes (
  moment_id bigint NOT NULL REFERENCES moments ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (moment_id, user_id)
);
CREATE INDEX moment_likes_user_idx ON moment_likes (user_id);

CREATE TABLE moment_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  moment_id bigint NOT NULL REFERENCES moments ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid REFERENCES admin_accounts
);
CREATE INDEX moment_comments_moment_idx ON moment_comments (moment_id, id) WHERE removed_at IS NULL;
CREATE INDEX moment_comments_user_idx ON moment_comments (user_id);
