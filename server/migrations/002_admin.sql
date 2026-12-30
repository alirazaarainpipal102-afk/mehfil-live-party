-- Administrators are a separate population from app users.
CREATE TABLE admin_permissions (
  key text PRIMARY KEY,
  description text NOT NULL
);
CREATE TABLE admin_roles (
  key text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL
);
CREATE TABLE admin_role_permissions (
  role_key text NOT NULL REFERENCES admin_roles ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES admin_permissions ON DELETE CASCADE,
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE admin_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text,
  mfa_secret text,
  mfa_enabled_at timestamptz,
  mfa_last_step bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','suspended')),
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_by uuid REFERENCES admin_accounts,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER admin_accounts_touch BEFORE UPDATE ON admin_accounts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE admin_account_roles (
  admin_id uuid NOT NULL REFERENCES admin_accounts ON DELETE CASCADE,
  role_key text NOT NULL REFERENCES admin_roles,
  granted_by uuid REFERENCES admin_accounts,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (admin_id, role_key)
);

CREATE TABLE admin_recovery_codes (
  admin_id uuid NOT NULL REFERENCES admin_accounts ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (admin_id, code_hash)
);

-- One-time links for a first password or a password reset.
CREATE TABLE admin_setup_tokens (
  token_hash text PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES admin_accounts ON DELETE CASCADE,
  reset_mfa boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES admin_accounts,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES admin_accounts ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  mfa_passed_at timestamptz,
  confirmed_at timestamptz,
  ip inet,
  user_agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX admin_sessions_admin_idx ON admin_sessions (admin_id) WHERE revoked_at IS NULL;

CREATE TABLE admin_login_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid REFERENCES admin_accounts,
  email citext NOT NULL,
  outcome text NOT NULL,
  ip inet,
  user_agent text NOT NULL DEFAULT '',
  new_device boolean NOT NULL DEFAULT false,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_login_events_admin_idx ON admin_login_events (admin_id, at DESC);
CREATE TRIGGER admin_login_events_immutable BEFORE UPDATE OR DELETE ON admin_login_events FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid REFERENCES admin_accounts,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  reason text,
  detail jsonb NOT NULL DEFAULT '{}',
  ip inet,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_at_idx ON audit_logs (at DESC);
CREATE INDEX audit_logs_target_idx ON audit_logs (target_type, target_id, at DESC);
CREATE INDEX audit_logs_admin_idx ON audit_logs (admin_id, at DESC);
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- Actions that need a second administrator.
CREATE TABLE approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  payload jsonb NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  requested_by uuid NOT NULL REFERENCES admin_accounts,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES admin_accounts,
  decided_at timestamptz,
  decision_note text,
  CONSTRAINT approver_is_someone_else CHECK (status NOT IN ('approved','rejected') OR (decided_by IS NOT NULL AND decided_by <> requested_by))
);
CREATE INDEX approval_requests_pending_idx ON approval_requests (requested_at) WHERE status = 'pending';

CREATE TABLE app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text NOT NULL,
  updated_by uuid REFERENCES admin_accounts,
  updated_at timestamptz NOT NULL DEFAULT now()
);
