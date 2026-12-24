import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { getLineUserFromRequest } from '@/lib/lineAuth';
import { isOpen, isUuid } from '@/lib/jobs';
import { hitRateLimit } from '@/lib/rateLimit';
import { cleanQuestion, questionSenderHash, QUESTION_MAX, QUESTION_MIN } from '@/lib/jobQuestions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

// 迷惑な送信を止めるための上限
const PER_SENDER_PER_HOUR = 3;
const PER_SENDER_PER_DAY = 10;
const GLOBAL_PER_HOUR = 200;

// ききたいこと：求人に匿名で質問する。運営の確認と企業の回答のあと、求人ページに公開される
export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    if (!isUuid(params.id)) throw new ValidationError('求人が見つかりません');
    const body = (await req.json().catch(() => ({}))) as { question?: unknown; website?: unknown };
    // ボット避け（画面には出さない欄。入っていたら受け付けたふりをして保存しない）
    if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ ok: true });

    const question = cleanQuestion(body.question);
    if (question.length < QUESTION_MIN) throw new ValidationError(`質問は${QUESTION_MIN}文字以上で書いてください`);
    if (question.length > QUESTION_MAX) throw new ValidationError(`質問は${QUESTION_MAX}文字以内で書いてください`);

    const db = getSupabaseAdmin();
    const { data: p } = await db.from('job_postings').select('id, status, expires_at').eq('id', params.id).maybeSingle();
    if (!p || !isOpen(p as { status: string; expires_at: string | null })) throw new ValidationError('この求人には質問できません（掲載が終わっています）');

    let lineUserId: string | null = null;
    try {
      lineUserId = (await getLineUserFromRequest(req))?.userId ?? null;
    } catch {
      lineUserId = null;
    }
    const sender = questionSenderHash(req, lineUserId);

    // 数えて記録するまでをDBの中で1件ずつ行う（同時に送っても上限を超えない）
    if (sender) {
      const ok =
        (await hitRateLimit(db, `question:hour:${sender}`, PER_SENDER_PER_HOUR, 3600)) &&
        (await hitRateLimit(db, `question:day:${sender}`, PER_SENDER_PER_DAY, 24 * 3600));
      if (!ok) throw new ValidationError('質問が続いています。時間をおいてからお試しください');
    }
    if (!(await hitRateLimit(db, 'question:all', GLOBAL_PER_HOUR, 3600))) throw new ValidationError('ただいま混み合っています。時間をおいてからお試しください');

    const { error } = await db.from('job_questions').insert({ posting_id: p.id, question, sender_hash: sender, status: 'question_review' });
    if (error) throw error;

    // スポンサーサイトにAIのふるい分けを頼む（入力は渡さない。失敗しても運営が画面を開いたときに行われる）
    const site = process.env.NEXT_PUBLIC_SPONSOR_SITE_URL || 'https://toyama-sponsor-hub.vercel.app';
    await fetch(`${site}/api/questions/screen`, { method: 'POST', signal: AbortSignal.timeout(20_000) }).catch(() => undefined);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
