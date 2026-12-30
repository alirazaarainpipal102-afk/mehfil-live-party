import { words } from './format';

export const KIND: Record<string, string> = { frame: 'Frame', entrance: 'Entrance effect', badge: 'Badge', banner: 'Banner' };
export const SOURCE: Record<string, string> = { purchase: 'Bought', vip: 'VIP', svip: 'SVIP', golden_glory: 'Golden Glory', event: 'Event', game: 'Game', admin: 'Administrator' };
export const sourceName = (s: string) => SOURCE[s] ?? words(s);
