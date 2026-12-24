import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse } from '@/lib/apiError';
import { getJob, noticeNo } from '@/lib/jobs';
import { listPublishedQuestions } from '@/lib/jobQuestions';

export const dynamic = 'force-dynamic';

// 求人の詳細。掲載を終えた求人は { closed: true }（「この求人は掲載を終了しました」と出す）
// 公開済みの「ききたいこと」（質問と回答）も一緒に返す
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const db = getSupabaseAdmin();
    const [r, no] = await Promise.all([getJob(db, params.id), noticeNo(db)]);
    if (!r) return NextResponse.json({ error: '求人が見つかりません' }, { status: 404 });
    // 公開済みの質問と回答（ききたいこと）。読めなくても求人は出す
    const questions = r.closed ? [] : await listPublishedQuestions(db, r.job.id).catch(() => []);
    return NextResponse.json({ ...r, noticeNo: no, questions }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return errorResponse(err);
  }
}
