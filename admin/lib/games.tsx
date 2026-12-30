import Link from 'next/link';

export const GAMES: Record<string, string> = { ludo: 'Ludo', trivia: 'Trivia', word: 'Word game', mini: 'Mini games' };
export const MODES: Record<string, string> = { classic: 'Classic', quick: 'Quick', mixed: 'Mixed', easy: 'Easy', hard: 'Hard', cards: 'Rang Cards', domino: 'Domino', truth: 'Truth & Dare' };
export const LANGUAGES: Record<string, string> = { en: 'English', ur: 'Urdu' };
const PAGES: [string, string][] = [['/games', 'Settings'], ['/games/questions', 'Questions and words'], ['/games/matches', 'Matches'], ['/games/box', 'Lucky Blind Box']];

export const GameTabs = ({ at }: { at: string }) => <nav className="row tabs" aria-label="Games">{PAGES.map(([href, label]) => <Link key={href} className="button" href={href} aria-current={at === href ? 'page' : undefined}>{label}</Link>)}</nav>;
