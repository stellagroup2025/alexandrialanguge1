import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

// Sólo se ejecuta en el panel: la web pública no pasa por aquí.
export async function middleware(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: ['/admin', '/admin/:path*'],
}
