/** SQL: the item in row i of inventory, as x. */
export const ITEM_OF_ROW = `LATERAL (
  SELECT 'frames' AS kind, id, name, asset_url, animated, NULL::int AS animation_ms FROM frames WHERE id = i.frame_id
  UNION ALL SELECT 'entrances', id, name, asset_url, animated, animation_ms FROM entrance_effects WHERE id = i.entrance_effect_id
  UNION ALL SELECT 'badges', id, name, asset_url, animated, NULL FROM badges WHERE id = i.badge_id
  UNION ALL SELECT kind || 's', id, name, asset_url, animated, NULL FROM decorations WHERE id = i.decoration_id)`;
