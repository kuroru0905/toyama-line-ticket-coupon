import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse } from '@/lib/apiError';
import { getVisit } from '@/lib/visits';

export const dynamic = 'force-dynamic';

// 見学きっぷの詳細。受付中でなければ { state } だけ返す
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const r = await getVisit(getSupabaseAdmin(), params.id);
    if (!r) return NextResponse.json({ error: '見学きっぷが見つかりません' }, { status: 404 });
    return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return errorResponse(err);
  }
}
