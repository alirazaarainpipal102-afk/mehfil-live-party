import { z } from 'zod';

/** VIP and SVIP are two separate ladders of ten levels with the same shape. Values are fixed here and safe to place in SQL. */
export const TRACKS = { vip: { table: 'vip_levels', column: 'vip_level', label: 'VIP' }, svip: { table: 'svip_levels', column: 'svip_level', label: 'SVIP' } } as const;
export const track = z.enum(['vip', 'svip']);
export type Track = z.output<typeof track>;
export const levelNumber = z.coerce.number().int().min(1).max(10);

/** What the server really does for a member. Nothing may be added here before some code acts on it. */
export const privileges = z.object({
  /** The name is shown in gold in rooms. */
  goldName: z.boolean().default(false),
  /** Listed before other guests in a room. */
  listFirst: z.boolean().default(false),
  /** May enter a public room that is already full, up to FULL_ROOM_EXTRA people more. */
  enterFullRooms: z.boolean().default(false),
  /** More moderators in the member's own room. */
  extraModerators: z.number().int().min(0).max(50).default(0),
  /** May come into a room without being announced or listed to other guests. The person switches it on; the owner and moderators still see them. */
  invisibleEntry: z.boolean().default(false),
  /** Cannot be kicked, nor banned by a moderator. The room's owner can still ban, and Mehfil Live can always act. */
  kickProtection: z.boolean().default(false),
  /** Coming into a public room is shown in every room. */
  globalEntryBanner: z.boolean().default(false),
}).strict();
export type Privileges = z.output<typeof privileges>;
export const FULL_ROOM_EXTRA = 50;

/** Who may join an SVIP level, besides the coins spent. */
export const eligibility = z.object({ minVipLevel: z.number().int().min(0).max(10).default(0), goldenGlory: z.boolean().default(false) }).strict();

/** SQL: highest level the person holds now, 0 for none. */
export const LEVEL = (t: Track, user: string) => `coalesce((SELECT max(x.level) FROM active_memberships x WHERE x.user_id = ${user} AND x.track = '${t}'), 0)`;
/** SQL: a membership of the person gives this right now. */
export const HAS = (user: string, key: Exclude<keyof Privileges, 'extraModerators'>) => `EXISTS (SELECT 1 FROM active_memberships x WHERE x.user_id = ${user} AND x.privileges @> '{"${key}": true}')`;
export const EXTRA_MODERATORS = (user: string) => `coalesce((SELECT max((x.privileges->>'extraModerators')::int) FROM active_memberships x WHERE x.user_id = ${user}), 0)`;
/** SQL: artwork of the frame the person wears now, '' for none. */
export const FRAME = (user: string) => `coalesce((SELECT f.asset_url FROM inventory i JOIN frames f ON f.id = i.frame_id WHERE i.user_id = ${user} AND i.equipped AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())), '')`;
/** SQL: the bubble, banner, name tag, mic wave and background the person uses now, as {kind: path of the artwork}. */
export const WEAR = (user: string) => `(SELECT coalesce(json_object_agg(i.decoration_kind, d.asset_url), '{}') FROM inventory i JOIN decorations d ON d.id = i.decoration_id WHERE i.user_id = ${user} AND i.equipped AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now()) AND d.asset_url <> '')`;
/** SQL: a frame, entrance or badge as JSON, NULL for none. */
export const ITEM = (table: 'frames' | 'entrance_effects' | 'badges' | 'decorations', id: string) =>
  `(SELECT json_build_object('id', d.id, 'name', d.name, 'assetUrl', d.asset_url, 'animated', d.animated${table === 'entrance_effects' ? `, 'animationMs', d.animation_ms` : ''}) FROM ${table} d WHERE d.id = ${id})`;
