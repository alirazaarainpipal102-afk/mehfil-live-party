import Link from 'next/link';

export const GAMES: Record<string, string> = { ludo: 'Ludo', trivia: 'Trivia', word: 'Word game', mini: 'Mini games', teenpatti: 'Teen Patti' };
/** Games whose points count in the ranking and in tournaments. */
export const RANKED = Object.fromEntries(Object.entries(GAMES).filter(([k]) => k !== 'teenpatti'));
export const PLAY: Record<string, string> = { lucky_wheel: 'Lucky Wheel', dice: 'Dice', teen_haath: 'Teen Haath', dawat: 'Greedy Dawat', dawat_pro: 'Greedy Dawat Pro', dawat_line: 'Greedy Dawat Line' };
export const SPOTS: Record<string, string> = { a: 'Hand A', b: 'Hand B', c: 'Hand C', samosa: 'Samosa', karahi: 'Karahi', jalebi: 'Jalebi', kebab: 'Kebab', chai: 'Chai', biryani: 'Biryani', gulab: 'Gulab jamun', mango: 'Mango', pakora: 'Pakora', barfi: 'Barfi', naan: 'Naan', kheer: 'Kheer', sajji: 'Sajji', sweet: 'Any sweet', savoury: 'Any savoury', red: 'Red', blue: 'Blue', green: 'Green', gold: 'Gold', small: 'Small (4 to 10)', big: 'Big (11 to 17)', odd: 'Odd', even: 'Even', triple: 'Three of the same' };
export const MODES: Record<string, string> = { classic: 'Classic', quick: 'Quick', mixed: 'Mixed', easy: 'Easy', hard: 'Hard', cards: 'Rang Cards', domino: 'Domino', truth: 'Truth & Dare', simple: 'Simple', pro: 'Pro', plus: 'Plus' };
export const LANGUAGES: Record<string, string> = { en: 'English', ur: 'Urdu' };
const PAGES: [string, string][] = [['/games', 'Settings'], ['/games/chance', 'Play points'], ['/games/questions', 'Questions and words'], ['/games/matches', 'Matches'], ['/games/box', 'Lucky Blind Box']];

export const GameTabs = ({ at }: { at: string }) => <nav className="row tabs" aria-label="Games">{PAGES.map(([href, label]) => <Link key={href} className="button" href={href} aria-current={at === href ? 'page' : undefined}>{label}</Link>)}</nav>;
