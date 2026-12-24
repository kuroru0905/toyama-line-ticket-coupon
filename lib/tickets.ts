import type { SupabaseClient } from '@supabase/supabase-js';
import type { CheckoutSession } from './stripe';

// Stripe のセッションが支払済みなら、対応する注文を paid に確定する。
// confirm API と webhook の両方から呼ばれる（どちらが先でも結果は同じ＝冪等）。
export async function markOrderPaidFromSession(
  supabase: SupabaseClient,
  session: CheckoutSession
): Promise<{ ok: boolean; orderId: string | null; reason?: string }> {
  const orderId = session.metadata?.order_id ?? null;
  if (!orderId) return { ok: false, orderId, reason: '注文IDがありません' };
  if (session.payment_status !== 'paid') {
    return { ok: false, orderId, reason: '支払いが完了していません' };
  }

  // 定員・二重購入の確認と確定は、DBの中でまとめて行う
  const { data, error } = await supabase.rpc('machikippu_confirm_ticket', { p_order: orderId, p_session: session.id });
  if (error) throw error;
  if (data === 'paid') return { ok: true, orderId };
  return { ok: false, orderId, reason: CONFIRM_MESSAGE[data as string] ?? '注文が見つかりません' };
}

// 確定できなかったときの案内。お金の返金は、外山企画サイト側のWebhookがまとめて行う（返金が二重にならないように）
const CONFIRM_MESSAGE: Record<string, string> = {
  duplicate: 'この公演のチケットはすでにお持ちです。2回目のお支払いは全額返金します',
  sold_out: '申し訳ありません。お支払いの間に満席になりました。お支払いは全額返金します',
  canceled: 'この注文は取り消されています。お支払い済みの場合は全額返金します',
};
