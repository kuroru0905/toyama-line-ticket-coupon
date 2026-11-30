import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { getLineUserFromRequest } from '@/lib/lineAuth';
import { isOpen, isUuid } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

const VIEW_DEDUP_MS = 30 * 60 * 1000; // 同じ人が同じ求人を続けて開いたときは1回に数える

// 求人ページの行動記録（数えるためだけ。企業には数しか渡さない）
// type: open（求人きっぷから求人ページを開いた）／view（求人の詳細を開いた）／apply_click（応募ボタンを押した）
// eventId：求人きっぷのリンクに付いているライブのID。LINEの中で開いたとき（ログイン済み）だけ、どの案内から来たかを結びつける
// LINEの外で開かれたときは、LINEのユーザーIDなしで記録する
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { type?: unknown; postingId?: unknown; eventId?: unknown };
    const type = body.type;
    if (type !== 'open' && type !== 'view' && type !== 'apply_click') throw new ValidationError('記録の種類が正しくありません');
    const eventId = isUuid(body.eventId) ? body.eventId : null;

    // ログインは任意（IDトークンが付いていれば確かめる。期限切れなどは「ログインなし」として扱う）
    let lineUserId: string | null = null;
    try {
      lineUserId = (await getLineUserFromRequest(req))?.userId ?? null;
    } catch {
      lineUserId = null;
    }

    const db = getSupabaseAdmin();

    // どの求人きっぷから来たか（ログイン済みで、そのライブの求人きっぷを受け取っている人だけ）
    let deliveryId: string | null = null;
    if (eventId && lineUserId) {
      const { data } = await db
        .from('job_page_deliveries')
        .select('id, opened_at')
        .eq('event_id', eventId)
        .eq('line_user_id', lineUserId)
        .not('sent_at', 'is', null)
        .maybeSingle();
      if (data) {
        deliveryId = data.id as string;
        if (type === 'open' && !data.opened_at) {
          await db.from('job_page_deliveries').update({ opened_at: new Date().toISOString() }).eq('id', data.id).is('opened_at', null);
        }
      }
    }
    if (type === 'open') return NextResponse.json({ ok: true });

    // view / apply_click：公開中の求人だけ数える
    if (!isUuid(body.postingId)) throw new ValidationError('求人が指定されていません');
    const { data: p } = await db.from('job_postings').select('id, status, expires_at').eq('id', body.postingId).maybeSingle();
    if (!p || !isOpen(p as { status: string; expires_at: string | null })) return NextResponse.json({ ok: true, counted: false });

    if (type === 'view' && lineUserId) {
      const { count } = await db
        .from('job_posting_events')
        .select('id', { count: 'exact', head: true })
        .eq('posting_id', p.id)
        .eq('line_user_id', lineUserId)
        .eq('event_type', 'view')
        .gt('created_at', new Date(Date.now() - VIEW_DEDUP_MS).toISOString());
      if ((count ?? 0) > 0) return NextResponse.json({ ok: true, counted: false });
    }

    const { error } = await db.from('job_posting_events').insert({ posting_id: p.id, line_user_id: lineUserId, event_type: type, delivery_id: deliveryId });
    if (error) throw error;
    return NextResponse.json({ ok: true, counted: true });
  } catch (err) {
    return errorResponse(err);
  }
}
