'use client';
import Link from 'next/link';
import { num } from './format';
import { Table, useCan } from './ui';

/** Who competes, on the rankings page and in events. */
export const BOARDS: Record<string, string> = { givers: 'Gift senders', receivers: 'Gift receivers', rooms: 'Rooms', hosts: 'Hosts', families: 'Families', agencies: 'Agencies', lucky: 'Lucky', golden_glory: 'Golden Glory', players: 'Game players' };
/** Lucky points on this board, coins on the others. */
export const ofPoints = (board: string | null) => board === 'players' || board === 'lucky';
/** Places come from finished games on this board, and from gifts on every other. */
export const ofGames = (board: string | null) => board === 'players';
const PAGE: Record<string, [string, string]> = {
  givers: ['/users', 'users.read'], receivers: ['/users', 'users.read'], players: ['/users', 'users.read'], lucky: ['/users', 'users.read'], golden_glory: ['/users', 'users.read'], hosts: ['/hosts', 'hosts.read'], rooms: ['/rooms', 'rooms.read'], families: ['/families', 'families.manage'], agencies: ['/agencies', 'hosts.read'],
};
export function BoardTable({ board, items, empty }: { board: string; items: any[]; empty: string }) {
  const can = useCan(), [page, need] = PAGE[board], sized = board === 'families' || board === 'agencies';
  return (
    <Table head={['Place', 'Name', board === 'families' ? 'Tag' : 'ID', ofPoints(board) ? 'Points' : 'Coins of gifts', ...(sized ? [board === 'families' ? 'Members' : 'Hosts'] : [])]} empty={empty}>
      {items.map((x) => <tr key={x.id}><td className="n">{num(x.place)}</td><td dir="auto">{can(need) ? <Link href={`${page}/${x.id}`}>{x.name}</Link> : x.name}</td><td>{x.code}</td><td className="n">{num(x.score)}</td>{sized && <td className="n">{num(x.members)}</td>}</tr>)}
    </Table>
  );
}
