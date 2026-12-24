import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../../lib/supabaseAdmin';
import { requireLineUser } from '../../../../lib/lineAuth';
import { createCheckoutSession } from '../../../../lib/stripe';
import { errorResponse, ValidationError } from '../../../../lib/apiError';
import { isUuid } from '../../../../lib/jobs';
import { getSaleState, formatJst } from '../../../../lib/eventWindows';
import { isActiveSponsorLineUser } from '../../../../lib/sponsorLink';

export const dynamic = 'force-dynamic';

// 席を押さえられなかったときの案内
const RESERVE_MESSAGE: Record<string, string> = {
  owned: 'この公演のチケットはすでにお持ちです',
  sold_out: '完売しました',
  held: '残りの席は、ほかの方が購入手続き中です。30分ほどで空くことがあるので、時間をおいてもう一度お試しください',
};

// チケット購入：注文(pending)を作り、Stripe Checkout の決済ページURLを返す
export async function POST(req: Request) {
  try {
    const user = await requireLineUser(req);
    const body = (await req.json().catch(() => ({}))) as { eventId?: string };
    if (!isUuid(body.eventId)) throw new ValidationError('公演IDが指定されていません');

    const supabase = getSupabaseAdmin();

    const { data: event, error: eventError } = await supabase
      .from('live_events')
      .select('id, title, price_jpy, capacity, starts_at, presale_start, general_sale_start, cancelled_at')
      .eq('id', body.eventId)
      .eq('is_published', true)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) {
      return NextResponse.json({ error: 'この公演は販売していません' }, { status: 404 });
    }

    if (event.cancelled_at) {
      return NextResponse.json({ error: 'この公演は中止になりました' }, { status: 409 });
    }

    // 販売期間のチェック（開演後は販売終了／先行販売はスポンサーのみ）
    const saleState = getSaleState(event);
    if (saleState === 'ended') {
      return NextResponse.json({ error: '開演時刻を過ぎたため、販売を終了しました' }, { status: 409 });
    }
    if (saleState === 'before') {
      const opens = event.presale_start || event.general_sale_start;
      return NextResponse.json(
        { error: opens ? `販売開始は ${formatJst(opens)} からです` : 'まだ販売を開始していません' },
        { status: 409 }
      );
    }
    if (saleState === 'presale') {
      const sponsor = await isActiveSponsorLineUser(supabase, user.userId);
      if (!sponsor) {
        const general = event.general_sale_start ? `一般販売は ${formatJst(event.general_sale_start)} からです。` : '';
        return NextResponse.json(
          {
            error: `現在はスポンサー先行販売中です。${general}スポンサーの方は、マイページから「LINEと連携する」を行ってください`,
          },
          { status: 403 }
        );
      }
    }

    // 席の仮押さえ：DBの中で1人ずつ順番に残席を数えてから注文(pending)を作る（同時に買っても定員を超えない）
    const { data: reserved, error: reserveError } = await supabase
      .rpc('machikippu_reserve_ticket', { p_event: event.id, p_line_user: user.userId, p_display_name: user.displayName })
      .single();
    if (reserveError) throw reserveError;
    const { result, order_id: orderId } = reserved as { result: string; order_id: string | null };
    if (result !== 'ok' || !orderId) {
      return NextResponse.json({ error: RESERVE_MESSAGE[result] ?? 'この公演は販売していません' }, { status: 409 });
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    try {
      const session = await createCheckoutSession({
        orderId,
        eventTitle: event.title,
        amountJpy: event.price_jpy,
        successUrl: `${origin}/?tab=tickets&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${origin}/?tab=tickets&canceled=1`,
      });
      const { error: saveError } = await supabase.from('ticket_orders').update({ stripe_session_id: session.id }).eq('id', orderId);
      if (saveError) throw saveError;
      return NextResponse.json({ url: session.url });
    } catch (err) {
      // 決済画面を作れなかったら、押さえた席をすぐ戻す
      await supabase.from('ticket_orders').update({ status: 'canceled' }).eq('id', orderId).eq('status', 'pending');
      throw err;
    }
  } catch (err) {
    return errorResponse(err);
  }
}
