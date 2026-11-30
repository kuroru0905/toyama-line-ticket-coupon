import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse } from '@/lib/apiError';
import { listOpenJobs, noticeNo } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

// 求人ページ：ジャンルごとの公開中の求人（誰でも見られる。個人ごとに中身は変えない）
export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const [genres, no] = await Promise.all([listOpenJobs(db), noticeNo(db)]);
    return NextResponse.json(
      { genres, noticeNo: no },
      // 掲載終了・審査の結果がすぐ反映されるよう、短めに
      { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' } }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
