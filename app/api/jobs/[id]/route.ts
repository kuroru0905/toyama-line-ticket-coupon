import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse } from '@/lib/apiError';
import { getJob, noticeNo } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

// 求人の詳細。掲載を終えた求人は { closed: true }（「この求人は掲載を終了しました」と出す）
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const db = getSupabaseAdmin();
    const [r, no] = await Promise.all([getJob(db, params.id), noticeNo(db)]);
    if (!r) return NextResponse.json({ error: '求人が見つかりません' }, { status: 404 });
    return NextResponse.json({ ...r, noticeNo: no }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return errorResponse(err);
  }
}
