import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/presenter') && !pathname.startsWith('/presenter/login')) {
    const authCookie = request.cookies.get('presenter-auth')

    if (authCookie?.value !== 'authenticated') {
      const url = request.nextUrl.clone()
      url.pathname = '/presenter/login'
      url.searchParams.set('callbackUrl', pathname)
      return NextResponse.redirect(url)
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/presenter/:path*'],
}
