import type { Metadata } from 'next';
import { PartnerShell } from '../../lib/partner';

export const metadata: Metadata = { title: 'Mehfil Live: hosts, agencies and coin sellers' };
export default function Layout({ children }: { children: React.ReactNode }) { return <PartnerShell>{children}</PartnerShell>; }
