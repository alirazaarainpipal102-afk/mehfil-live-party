-- Run once by the database owner, after the first migration:
--   psql "$MIGRATE_DATABASE_URL" -v password="'a long random password'" -f sql/app_role.sql
-- The running server connects as mehfil_app. That role owns nothing, so it cannot disable the triggers
-- that protect the ledger, or rewrite history.
CREATE ROLE mehfil_app LOGIN PASSWORD :password;
GRANT USAGE ON SCHEMA public TO mehfil_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mehfil_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mehfil_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mehfil_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO mehfil_app;
REVOKE UPDATE, DELETE ON ledger_transactions, ledger_entries, audit_logs, admin_login_events, withdrawal_events, moderation_actions FROM mehfil_app;
REVOKE DELETE ON accounts FROM mehfil_app;
REVOKE INSERT, UPDATE, DELETE ON schema_migrations, admin_roles, admin_permissions, admin_role_permissions FROM mehfil_app;
