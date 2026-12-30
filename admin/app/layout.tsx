import type { Metadata } from 'next';
import { connection } from 'next/server';
import './globals.css';

export const metadata: Metadata = { title: 'Mehfil Live Admin', robots: { index: false, follow: false }, icons: '/logo.svg' };
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection(); // Rendered per request, because each response carries its own script nonce.
  return <html lang="en"><body>{children}</body></html>;
}
