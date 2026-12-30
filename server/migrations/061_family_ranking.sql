-- When each person was in each family, read from the family's own history. until_at is 'infinity' for a present member.
-- A gift counts for the family its sender was in at that moment, so leaving or joining later changes no ranking.
CREATE INDEX family_log_user_idx ON family_log (user_id, family_id, id) WHERE action IN ('created','joined','left','remove','account_deleted');
CREATE VIEW family_stints AS
SELECT a.family_id, a.user_id, a.at AS from_at,
  coalesce((SELECT z.at FROM family_log z WHERE z.family_id = a.family_id AND z.user_id = a.user_id AND z.id > a.id AND z.action IN ('left','remove','account_deleted') ORDER BY z.id LIMIT 1), 'infinity') AS until_at
FROM family_log a WHERE a.action IN ('created','joined');
