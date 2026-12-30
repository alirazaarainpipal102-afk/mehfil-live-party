import { z } from 'zod';
import { BLOCKED } from '../common/access.js';

const days = z.number().int().min(1).max(365);
/** Every filter given must match. {} means everybody. */
export const audience = z.object({
  /** ID numbers as shown in the app. */
  publicIds: z.array(z.number().int().positive()).min(1).max(500).optional(),
  language: z.enum(['en', 'ur']).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  group: z.enum(['vip', 'svip', 'hosts', 'sellers', 'agency_owners', 'family_members', 'verified']).optional(),
  joinedWithinDays: days.optional(),
  activeWithinDays: days.optional(),
  inactiveForDays: days.optional(),
}).strict();
export type Audience = z.output<typeof audience>;

const GROUP: Record<NonNullable<Audience['group']>, string> = {
  vip: 'EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.vip_level IS NOT NULL AND now() BETWEEN m.starts_at AND m.ends_at)',
  svip: 'EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.svip_level IS NOT NULL AND now() BETWEEN m.starts_at AND m.ends_at)',
  hosts: `EXISTS (SELECT 1 FROM hosts h WHERE h.user_id = u.id AND h.status = 'approved')`,
  sellers: `EXISTS (SELECT 1 FROM sellers s WHERE s.user_id = u.id AND s.status = 'approved')`,
  agency_owners: `EXISTS (SELECT 1 FROM agencies a WHERE a.owner_id = u.id AND a.status = 'approved')`,
  family_members: 'EXISTS (SELECT 1 FROM family_members f WHERE f.user_id = u.id)',
  verified: 'u.verified_at IS NOT NULL',
};

/** SQL condition over users u and profiles p. Blocked and deleted accounts are never included. */
export function audienceSql(a: Audience, args: unknown[]) {
  const arg = (v: unknown) => `$${args.push(v)}`;
  const c = [`NOT ${BLOCKED}`];
  if (a.publicIds) c.push(`u.public_id = ANY(${arg(a.publicIds)}::bigint[])`);
  if (a.language) c.push(`p.language = ${arg(a.language)}`);
  if (a.country) c.push(`p.country = ${arg(a.country)}`);
  if (a.group) c.push(GROUP[a.group]);
  if (a.joinedWithinDays) c.push(`u.created_at > now() - make_interval(days => ${arg(a.joinedWithinDays)})`);
  if (a.activeWithinDays) c.push(`u.last_seen_at > now() - make_interval(days => ${arg(a.activeWithinDays)})`);
  if (a.inactiveForDays) c.push(`coalesce(u.last_seen_at, u.created_at) < now() - make_interval(days => ${arg(a.inactiveForDays)})`);
  return c.join(' AND ');
}
