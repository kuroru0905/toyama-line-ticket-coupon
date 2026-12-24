import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { requireLineUser } from '../../../../../lib/lineAuth';
import { errorResponse } from '../../../../../lib/apiError';
import { isUuid } from '../../../../../lib/jobs';
import { getEntryState, getEntryWindow, formatJst } from '../../../../../lib/eventWindows';

export const dynamic = 'force-dynamic';

// 入場時にチケットを使用済みにする（本人の支払済みチケットのみ／開演3時間前〜開演日の23:59）
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const orderId = (await context.params).id;
    if (!isUuid(orderId)) {
      return NextResponse.json({ error: 'チケットIDが指定されていません' }, { status: 400 });
    }

    const user = await requireLineUser(req);
    const supabase = getSupabaseAdmin();

    const { data: order, error: orderError } = await supabase
      .from('ticket_orders')
      .select('id, status, disputed_at, live_events(starts_at, cancelled_at)')
      .eq('id', orderId)
      .eq('line_user_id', user.userId)
      .maybeSingle();
    if (orderError) throw orderError;
    const ev = order?.live_events as
      | { starts_at: string; cancelled_at: string | null }
      | { starts_at: string; cancelled_at: string | null }[]
      | null
      | undefined;
    const evRow = Array.isArray(ev) ? ev[0] : ev;
    const startsAt = evRow?.starts_at;
    if (evRow?.cancelled_at) {
      return NextResponse.json({ error: 'この公演は中止になりました（お支払いは全額返金します）' }, { status: 409 });
    }
    if (!order || !startsAt) {
      return NextResponse.json({ error: 'このチケットは利用できません' }, { status: 404 });
    }
    if (order.disputed_at) {
      return NextResponse.json({ error: 'カード会社でお支払いを確認中のため、このチケットは使えません。運営にお問い合わせください' }, { status: 409 });
    }
    if (order.status === 'paid') {
      const state = getEntryState(startsAt);
      const win = getEntryWindow(startsAt);
      if (state === 'not_yet') {
        return NextResponse.json(
          { error: `入場受付は ${formatJst(win.opensAt)} から（開演3時間前）です` },
          { status: 409 }
        );
      }
      if (state === 'closed') {
        return NextResponse.json({ error: '入場受付は終了しました（開演日の23:59まで）' }, { status: 409 });
      }
    }

    const { data: updated, error } = await supabase
      .from('ticket_orders')
      .update({ status: 'used', used_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('line_user_id', user.userId)
      .eq('status', 'paid')
      .is('disputed_at', null)
      .select('id, event_id, status, amount_jpy, paid_at, used_at')
      .maybeSingle();

    if (error) throw error;
    if (!updated) {
      return NextResponse.json(
        { error: 'このチケットはすでに使用済みか、利用できません' },
        { status: 409 }
      );
    }
    return NextResponse.json({ ticket: updated });
  } catch (err) {
    return errorResponse(err);
  }
}
