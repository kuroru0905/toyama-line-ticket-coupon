import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse } from '@/lib/apiError';
import { listOpenVisits } from '@/lib/visits';

export const dynamic = 'force-dynamic';

// 受付中の見学きっぷ（誰でも見られる。個人ごとに中身は変えない）
export async function GET() {
  try {
    const visits = await listOpenVisits(getSupabaseAdmin());
    return NextResponse.json({ visits }, { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' } });
  } catch (err) {
    return errorResponse(err);
  }
}
