-- Our own artwork for the VIP and SVIP levels. The pictures lie in server/artwork; "migrate" loads each one once
-- (common/artwork.ts), so what the owner changes later in the panel is never put back.
CREATE TABLE builtin_artwork (
  key text PRIMARY KEY,
  media_id uuid NOT NULL REFERENCES media_assets,
  added_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER builtin_artwork_fixed BEFORE UPDATE OR DELETE ON builtin_artwork FOR EACH ROW EXECUTE FUNCTION forbid_change();
