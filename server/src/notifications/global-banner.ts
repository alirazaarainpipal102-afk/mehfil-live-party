import type { Sql } from '../common/db.js';

export const BANNER = `b.id, b.body, b.body_ur AS "bodyUr", b.event_id AS "eventId", b.until_at AS "until"`;
/** The banner that people who open the app now should still see. */
export const bannerNow = (sql: Sql) => sql.one(`SELECT ${BANNER} FROM global_banners b WHERE b.ended_at IS NULL AND b.until_at > now() ORDER BY b.created_at DESC LIMIT 1`);
