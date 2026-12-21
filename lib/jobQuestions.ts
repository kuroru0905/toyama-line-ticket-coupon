// ききたいこと（匿名Q&A）：若者側の共通処理
// ・質問は匿名。LINE ID や IP はそのまま保存せず、連投を防ぐための指紋（HMAC）だけ残す
// ・AIのふるい分けはスポンサーサイトで行う（LINEアプリはAIを呼ばない）。ここでは「運営の確認待ち」で保存するだけ
// ・若者に見せるのは、しゅーまが確かめて公開した質問と回答だけ
import { createHmac } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PublishedQuestion = { id: string; question: string; answer: string; publishedAt: string | null };

export const QUESTION_MIN = 5;
export const QUESTION_MAX = 300;

// 質問した人の指紋。LINEでログインしていればLINEのID、なければIPから作る。元には戻せない
export function questionSenderHash(req: Request, lineUserId: string | null): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!key) return null;
  let src: string;
  if (lineUserId) src = `job-question:line:${lineUserId}`;
  else {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
    if (!ip) return null;
    src = `job-question:ip:${ip}`;
  }
  return createHmac('sha256', key).update(src).digest('hex');
}

export function cleanQuestion(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim() : '';
  return s.slice(0, QUESTION_MAX + 1);
}

// 公開済みの質問と回答（新しい順・最大50件）
export async function listPublishedQuestions(db: SupabaseClient, postingId: string): Promise<PublishedQuestion[]> {
  const { data, error } = await db
    .from('job_questions')
    .select('id, question, answer, published_at')
    .eq('posting_id', postingId)
    .eq('status', 'published')
    .not('answer', 'is', null)
    .order('published_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).map((q) => ({
    id: q.id as string,
    question: q.question as string,
    answer: q.answer as string,
    publishedAt: (q.published_at as string | null) ?? null,
  }));
}
