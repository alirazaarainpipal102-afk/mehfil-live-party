import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';

const DIR = fileURLToPath(new URL('../../../artwork/', import.meta.url));
/** Names of the designs of VIP 1 to 10 and SVIP 1 to 10. Each has a frame, an entrance and a bubble that no other one has. */
const LEVELS = {
  vip: ['Bronze Laurel', 'Steel Knight', 'Ocean Pearl', 'Emerald Garden', 'Midnight Moon', 'Ruby Rose', 'Butterfly', 'Peacock', 'Ice Crystal', 'Golden Sun'],
  svip: ['Royal Lotus', 'Grand Palace', 'Emerald Cobra', 'Crossed Swords', 'Winged Heart', 'Galaxy', 'Phoenix', 'Dragon', 'Diamond Angel', 'Emperor'],
} as const;
/** The first ten designs of the store: name, and how costly it is beside the others. */
const STORE = {
  blossom: ['Cherry Blossom', 1], lantern: ['Moon and Lanterns', 1.5], truck: ['Truck Art', 2], cricket: ['Cricket Star', 1], music: ['Melody', 1.5],
  cat: ['Lucky Cat', 1], honey: ['Honey Bee', 1.5], candy: ['Candy', 1], neon: ['Neon Night', 2.5], koi: ['Golden Koi', 2],
} as const;
const WAVES = {
  ripple: ['Golden Ripple', 1], equalizer: ['Sound Bars', 1], fire: ['Ring of Fire', 2], lightning: ['Lightning', 2.5], petals: ['Falling Petals', 1.5],
  stars: ['Star Circle', 1.5], hearts: ['Beating Hearts', 1], hexagons: ['Neon Hexagon', 1.5], comets: ['Comets', 2], spiral: ['Colour Spiral', 2],
} as const;
const SKIES = {
  palace: ['Palace Night', 2.5], ocean: ['Ocean Voyage', 1.5], icevalley: ['Ice Valley', 1.5], rosegarden: ['Rose Garden', 1], galaxy: ['Galaxy', 2],
  throne: ['Throne Hall', 3], moonlight: ['Moonlit Lanterns', 1], neoncity: ['Neon City', 2], sakura: ['Sakura Hills', 1.5], lotuslake: ['Lotus Lake', 1.5],
} as const;

type Table = 'frames' | 'entrance_effects' | 'badges' | 'decorations';
interface Piece {
  /** The name of the file, and its place in builtin_artwork. */
  key: string; table?: Table; decoration?: 'bubble' | 'banner' | 'name_tag' | 'mic_wave' | 'background'; name?: string; ms?: number; still?: boolean;
  /** The level it belongs to, and the column there. */
  level?: { track: 'vip' | 'svip'; n: number; column: 'frame_id' | 'badge_id' | 'entrance_effect_id' | 'bubble_id' };
  /** Coins for 7 days. 30 days cost three times as much, and for ever twelve times. */
  week?: number;
}
/** How long an entrance lasts: pictures x 78 ms in tools/artwork/pack_designs.py. SVIP stays longest. */
const LONG = 48 * 78, SHORT = 32 * 78;
/** Coins for 7 days of the plainest design of each kind. 1,000,000 coins are PKR 300. */
const WEEK = { frame: 200_000, entrance: 300_000, bubble: 60_000, banner: 100_000, name_tag: 50_000, mic_wave: 80_000, background: 150_000 };

export const PIECES: Piece[] = [
  ...(['vip', 'svip'] as const).flatMap((track) => LEVELS[track].flatMap((name, i): Piece[] => {
    const n = i + 1, at = `${track}_${n}`, on = (column: NonNullable<Piece['level']>['column']) => ({ track, n, column });
    return [
      { key: `emblem_${at}` }, { key: `badge_${at}`, table: 'badges', name: `${track.toUpperCase()} ${n} Badge`, still: true, level: on('badge_id') },
      // "own_" tells them from the first set, which had one shape in ten colours.
      { key: `own_frame_${at}`, table: 'frames', name: `${name} Frame`, level: on('frame_id') },
      { key: `own_entrance_${at}`, table: 'entrance_effects', name: `${name} Entrance`, ms: track === 'svip' ? LONG : SHORT, level: on('entrance_effect_id') },
      { key: `own_bubble_${at}`, table: 'decorations', decoration: 'bubble', name: `${name} Bubble`, level: on('bubble_id') },
    ];
  })),
  ...Object.entries(STORE).flatMap(([key, [name, cost]]): Piece[] => [
    { key: `frame_${key}`, table: 'frames', name: `${name} Frame`, week: WEEK.frame * cost },
    { key: `entrance_${key}`, table: 'entrance_effects', name: `${name} Entrance`, ms: SHORT, week: WEEK.entrance * cost },
    { key: `bubble_${key}`, table: 'decorations', decoration: 'bubble', name: `${name} Bubble`, week: WEEK.bubble * cost },
    { key: `banner_${key}`, table: 'decorations', decoration: 'banner', name: `${name} Banner`, week: WEEK.banner * cost },
    { key: `name_tag_${key}`, table: 'decorations', decoration: 'name_tag', name: `${name} Name Tag`, week: WEEK.name_tag * cost },
  ]),
  ...Object.entries(WAVES).map(([key, [name, cost]]): Piece => ({ key: `mic_wave_${key}`, table: 'decorations', decoration: 'mic_wave', name, week: WEEK.mic_wave * cost })),
  ...Object.entries(SKIES).map(([key, [name, cost]]): Piece => ({ key: `background_${key}`, table: 'decorations', decoration: 'background', name, still: true, week: WEEK.background * cost })),
];

/**
 * Loads our own artwork: the emblems the app shows, what each VIP and SVIP level gives, and the first items of the store with their prices.
 * Each piece is added once, so nothing an administrator changed or switched off is touched again. A level gets a piece only when it has none,
 * or still has one of the first set.
 */
export async function addArtwork(c: pg.Client): Promise<number> {
  const have = new Set((await c.query('SELECT key FROM builtin_artwork')).rows.map((r) => r.key as string));
  let added = 0;
  for (const p of PIECES) {
    if (have.has(p.key)) continue;
    const moves = !p.still, media = await addPicture(c, p.key, moves);
    if (p.table) {
      const row: Record<string, unknown> = { name: p.name, asset_url: `/v1/media/${media}`, animated: moves, eligibility: p.level?.track ?? 'all', min_level: p.level?.n ?? 0 };
      if (p.ms) row.animation_ms = p.ms;
      if (p.decoration) row.kind = p.decoration;
      if (p.week) Object.assign(row, { price_coins: p.week, duration_days: 7, more_offers: JSON.stringify([{ days: 30, coins: p.week * 3 }, { days: null, coins: p.week * 12 }]) });
      const columns = Object.keys(row);
      const id = (await c.query(
        `INSERT INTO ${p.table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(row))).rows[0].id as string;
      if (p.level) {
        const { track, n, column } = p.level;
        await c.query(
          `UPDATE ${track}_levels l SET ${column} = $2 WHERE level = $1 AND (${column} IS NULL OR EXISTS (
             SELECT 1 FROM ${p.table} d JOIN builtin_artwork b ON d.asset_url = '/v1/media/' || b.media_id WHERE d.id = l.${column} AND b.key NOT LIKE 'own\\_%'))`, [n, id]);
      }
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
