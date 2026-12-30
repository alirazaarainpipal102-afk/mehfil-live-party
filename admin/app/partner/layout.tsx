import type { Metadata } from 'next';
import { PartnerShell } from '../../lib/partner';

export const metadata: Metadata = { title: 'Mehfil Live: hosts and agencies' };
export default function Layout({ children }: { children: React.ReactNode }) { return <PartnerShell>{children}</PartnerShell>; }
