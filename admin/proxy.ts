import { NextResponse, type NextRequest } from 'next/server';

// What the partner web pages (hosts, agencies, coin sellers) need. They use a bearer token, never the administrator cookie.
const PARTNER = ['/api/v1/auth/', '/api/v1/me/host', '/api/v1/me/agency', '/api/v1/seller', '/api/v1/files/'];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // Same-origin API: keeps the session cookie SameSite=Strict and needs no CORS. Only the routes the web pages use pass.
  if (pathname.startsWith('/api/')) {
    // With SERVE_APP_API this address also serves the phone app (one-service hosting, see deploy/start.sh).
    if (!/^\/api\/v1\/(admin|media|pictures)\//.test(pathname) && !PARTNER.some((p) => pathname.startsWith(p)) && process.env.SERVE_APP_API !== 'true') return new NextResponse(null, { status: 404 });
    return NextResponse.rewrite(new URL(pathname.slice(4) + search, process.env.API_URL ?? 'http://127.0.0.1:4000'));
  }
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(req.headers);
  headers.set('Content-Security-Policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}
export const config = { matcher: ['/((?!_next/static|_next/image|fonts/|logo.svg).*)'] };
