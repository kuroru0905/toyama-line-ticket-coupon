import { NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { getLineUserFromRequest } from '@/lib/lineAuth';
import { isUuid } from '@/lib/jobs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// 迷惑な送信を止めるための上限
const PER_IP_PER_HOUR = 5;
const GLOBAL_PER_HOUR = 100;

function clean(v: unknown, max: number): string {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim() : '';
  return s.slice(0, max + 1);
}

// 送信元（IPアドレス）は、そのままでは保存しない（ハッシュにして回数制限にだけ使う）
function ipHash(req: Request): string | null {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!ip || !key) return null;
  return createHmac('sha256', key).update(`job-report:${ip}`).digest('hex').slice(0, 32);
}

// 「内容が違う」を知らせる（求人ページの専用フォーム）。運営が管理画面で確かめる
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    if (!isUuid(params.id)) throw new ValidationError('求人が見つかりません');
    const body = (await req.json().catch(() => ({}))) as { message?: unknown; contact?: unknown; website?: unknown };
    // ボット避け（画面には出さない欄。入っていたら受け付けたふりをして保存しない）
    if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ ok: true });

    const message = clean(body.message, 1000);
    if (!message) throw new ValidationError('どこが違うかを書いてください');
    if (message.length > 1000) throw new ValidationError('1000文字以内で書いてください');
    const contact = clean(body.contact, 200);
    if (contact.length > 200) throw new ValidationError('連絡先は200文字以内で書いてください');

    const db = getSupabaseAdmin();
    const { data: p } = await db.from('job_postings').select('id, published_at').eq('id', params.id).maybeSingle();
    if (!p || !p.published_at) throw new ValidationError('求人が見つかりません');

    const hour = new Date(Date.now() - 3600 * 1000).toISOString();
    const hash = ipHash(req);
    if (hash) {
      const { count } = await db.from('job_posting_reports').select('id', { count: 'exact', head: true }).eq('ip_hash', hash).gt('created_at', hour);
      if ((count ?? 0) >= PER_IP_PER_HOUR) throw new ValidationError('送信が続いています。時間をおいてからお試しください');
    }
    const { count: all } = await db.from('job_posting_reports').select('id', { count: 'exact', head: true }).gt('created_at', hour);
    if ((all ?? 0) >= GLOBAL_PER_HOUR) throw new ValidationError('ただいま混み合っています。時間をおいてからお試しください');

    let lineUserId: string | null = null;
    try {
      lineUserId = (await getLineUserFromRequest(req))?.userId ?? null;
    } catch {
      lineUserId = null;
    }

    const { error } = await db
      .from('job_posting_reports')
      .insert({ posting_id: p.id, message, contact: contact || null, line_user_id: lineUserId, ip_hash: hash });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
