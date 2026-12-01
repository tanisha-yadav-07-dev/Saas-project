import { NextResponse, type NextRequest } from 'next/server';

/** acme.yourapp.com/<path>  ->  /t/<path>  (the tenant is re-derived from Host on the server). */
export function middleware(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').toLowerCase();
  const root = (process.env.ROOT_DOMAIN ?? '').toLowerCase();
  if (!root || !host.endsWith(`.${root}`)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/t${url.pathname === '/' ? '' : url.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ['/((?!api|_next|favicon.ico).*)'] };
