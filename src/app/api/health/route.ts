import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
export const dynamic = 'force-dynamic';
export function GET() {
  return NextResponse.json({ ok: true, service: 'barberloop', supabase: isSupabaseConfigured(), time: new Date().toISOString() });
}
