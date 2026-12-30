import type { NextConfig } from 'next';

export default {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  ] }],
} satisfies NextConfig;
