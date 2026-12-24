import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { errorResponse, ValidationError } from '@/lib/apiError';
import { getLineUserFromRequest } from '@/lib/lineAuth';
import { isOpen, isUuid } from '@/lib/jobs';
import { ipHash } from '@/lib/ipHash';
import { getVisit } from '@/lib/visits';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// 水増しを防ぐための回数のルール（企業に見せる数字を外からふくらませられないように）
const VIEW_DEDUP_MS = 30 * 60 * 1000; // 同じ人（LINEの外では同じ送信元）が同じ求人を開いても、30分に1回だけ数える
const APPLY_DEDUP_MS = 60 * 60 * 1000; // 応募ボタンは、同じ人・同じ求人で1時間に1回だけ数える
const PER_SOURCE_PER_HOUR = 120; // どの送信元も、1時間に数える記録はここまで

// 求人ページの行動記録（数えるためだけ。企業には数しか渡さない）
// postingId（求人）か visitId（見学きっぷ）のどちらかを受け取る。見学きっぷも同じ数え方
// type: open（求人きっぷから求人ページを開いた）／view（求人の詳細を開いた）／apply_click（応募ボタンを押した）
// eventId：求人きっぷのリンクに付いているライブのID。LINEの中で開いたとき（ログイン済み）だけ、どの案内から来たかを結びつける
// LINEの外で開かれたときは、LINEのユーザーIDなしで記録する（送信元はハッシュにして回数の制限にだけ使う）
export async function POST(req: Request) {
  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as { type?: unknown; postingId?: unknown; visitId?: unknown; eventId?: unknown };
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

    // view / apply_click：公開中の求人・受付中の見学きっぷだけ数える
    const skip = NextResponse.json({ ok: true, counted: false });
    let table = 'job_posting_events';
    let target: { posting_id: string } | { visit_id: string };
    if (isUuid(body.visitId)) {
      if ((await getVisit(db, body.visitId))?.state !== 'open') return skip;
      table = 'workplace_visit_events';
      target = { visit_id: body.visitId };
    } else {
      if (!isUuid(body.postingId)) throw new ValidationError('求人が指定されていません');
      const { data: p } = await db.from('job_postings').select('id, status, expires_at').eq('id', body.postingId).maybeSingle();
      if (!p || !isOpen(p as { status: string; expires_at: string | null })) return skip;
      target = { posting_id: p.id as string };
    }

    const hash = ipHash(req, 'job-track');

    // 送信元ごとの上限（LINEの外からの連打を止める）
    if (hash) {
      const { count } = await db
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('ip_hash', hash)
        .gt('created_at', new Date(Date.now() - 3600 * 1000).toISOString());
      if ((count ?? 0) >= PER_SOURCE_PER_HOUR) return skip;
    } else if (!lineUserId) {
      // 送信元もLINEのユーザーも分からない記録は数えない
      return skip;
    }

    // 同じ人（ログインなしなら同じ送信元）の続けての記録は1回に数える
    const windowMs = type === 'view' ? VIEW_DEDUP_MS : APPLY_DEDUP_MS;
    const since = new Date(Date.now() - windowMs).toISOString();
    // 同じ人・同じ対象・同じ種類の、いちばん古い記録
    const first = async (): Promise<string | null> => {
      const q = db.from(table).select('id').match(target).eq('event_type', type).gt('created_at', since);
      const { data, error } = await (lineUserId ? q.eq('line_user_id', lineUserId) : q.eq('ip_hash', hash as string).is('line_user_id', null))
        .order('created_at')
        .order('id')
        .limit(1);
      if (error) throw error;
      return (data?.[0]?.id as string | undefined) ?? null;
    };
    if (await first()) return skip;

    const { data: added, error } = await db
      .from(table)
      .insert({ ...target, line_user_id: lineUserId, event_type: type, delivery_id: deliveryId, ip_hash: hash })
      .select('id')
      .single();
    if (error) throw error;
    // 同時に何度も送られると、上の確認をすり抜けて重なって入る。入れたあとにもう一度見て、最初の1件だけを残す
    const kept = await first();
    if (kept && kept !== added.id) {
      await db.from(table).delete().eq('id', added.id);
      return skip;
    }
    return NextResponse.json({ ok: true, counted: true });
  } catch (err) {
    return errorResponse(err);
  }
}
