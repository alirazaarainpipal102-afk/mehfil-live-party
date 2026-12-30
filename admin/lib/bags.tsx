import { words } from './format';

export const KIND: Record<string, string> = { frame: 'Frame', entrance: 'Entrance effect', badge: 'Badge', bubble: 'Chat bubble', banner: 'Profile banner', name_tag: 'Name tag', mic_wave: 'Mic wave', background: 'Room background' };
export const SOURCE: Record<string, string> = { purchase: 'Bought', vip: 'VIP', svip: 'SVIP', golden_glory: 'Golden Glory', event: 'Event', game: 'Game', admin: 'Administrator' };
export const sourceName = (s: string) => SOURCE[s] ?? words(s);
