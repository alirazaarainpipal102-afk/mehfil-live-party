import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';

const DIR = fileURLToPath(new URL('../../../artwork/', import.meta.url));
const TRACKS = [['vip', 'VIP'], ['svip', 'SVIP']] as const;
const KINDS = [['emblem', null, null, ''], ['frame', 'frames', 'frame_id', 'Frame'], ['badge', 'badges', 'badge_id', 'Badge'], ['entrance', 'entrance_effects', 'entrance_effect_id', 'Entrance']] as const;
/** How long one round of an entrance lasts: STEPS x MS in tools/artwork/pack.py. */
const ENTRANCE_MS = 2520;

/**
 * Loads the moving emblems the app shows, and puts our own frame, badge and entrance on each level that has none yet. None of them has a price, and levels stay off until the
 * owner opens them. Each picture is added once: nothing an administrator changed is touched again.
 */
export async function addArtwork(c: pg.Client): Promise<number> {
  const have = new Set((await c.query('SELECT key FROM builtin_artwork')).rows.map((r) => r.key as string));
  let added = 0;
  for (const [track, label] of TRACKS) for (let level = 1; level <= 10; level++) for (const [kind, table, column, title] of KINDS) {
    const key = `${kind}_${track}_${level}`;
    if (have.has(key) || (kind === 'entrance' && track === 'vip')) continue; // only SVIP levels come with an entrance
    const moves = kind !== 'badge', media = await addPicture(c, key, moves);
    if (table) {
      const timed = kind === 'entrance';
      const item = (await c.query(`INSERT INTO ${table} (name, asset_url, animated, eligibility, min_level${timed ? ', animation_ms' : ''}) VALUES ($1, $2, $3, $4, $5${timed ? `, ${ENTRANCE_MS}` : ''}) RETURNING id`,
        [`${label} ${level} ${title}`, `/v1/media/${media}`, moves, track, level])).rows[0].id as string;
      await c.query(`UPDATE ${track}_levels SET ${column} = $2 WHERE level = $1 AND ${column} IS NULL`, [level, item]);
    }
    added++;
  }
  return added + await addLucky(c, have) + await addRankingBadges(c, have);
}

/** The badges and frames that lucky points open, and the badges the server gives itself. */
async function addLucky(c: pg.Client, have: Set<string>) {
  let added = 0;
  for (const [key, table, name] of [['badge_lucky_star', 'badges', 'Lucky Star'], ['badge_lucky_legend', 'badges', 'Lucky Legend'], ['badge_lucky_champion', 'badges', 'Lucky Champion'], ['badge_prime', 'badges', 'Prime'], ['frame_lucky_clover', 'frames', 'Lucky Clover Frame'], ['frame_lucky_legend', 'frames', 'Lucky Legend Frame']] as const) {
    if (have.has(key)) continue;
    const media = await addPicture(c, key, false), column = table === 'frames' ? 'frame_id' : 'badge_id';
    await c.query(`UPDATE ${table} SET asset_url = $1 WHERE name = $2 AND asset_url = '' AND id IN (SELECT ${column} FROM lucky_milestones${table === 'badges' ? ' UNION SELECT badge_id FROM builtin_badges' : ''})`, [`/v1/media/${media}`, name]);
    added++;
  }
  return added;
}

/** Gold, silver and bronze for every ranking, and for the winners of events. */
async function addRankingBadges(c: pg.Client, have: Set<string>) {
  let added = 0;
  for (const r of (await c.query('SELECT board, place, badge_id FROM ranking_badges ORDER BY board, place')).rows) {
    const key = `badge_top_${r.board}_${r.place}`;
    if (have.has(key)) continue;
    await c.query(`UPDATE badges SET asset_url = $1 WHERE id = $2 AND asset_url = ''`, [`/v1/media/${await addPicture(c, key, false)}`, r.badge_id]);
    added++;
  }
  return added;
}

async function addPicture(c: pg.Client, key: string, moves: boolean) {
  const data = await readFile(`${DIR}${key}.webp`), sha = createHash('sha256').update(data).digest('hex');
  await c.query(`INSERT INTO media_assets (sha256, content_type, animated, bytes, data) VALUES ($1, 'image/webp', $2, $3, $4) ON CONFLICT (sha256) DO NOTHING`, [sha, moves, data.length, data]);
  const media = (await c.query('SELECT id FROM media_assets WHERE sha256 = $1', [sha])).rows[0].id as string;
  await c.query('INSERT INTO builtin_artwork (key, media_id) VALUES ($1, $2)', [key, media]);
  return media;
}
