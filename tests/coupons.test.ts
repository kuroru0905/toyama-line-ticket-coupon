// クーポン：入場した人が、そのライブに協賛したお店で、各店1回ずつ、ライブの3か月後まで使える
import { describe, expect, it } from 'vitest';
import { GET as list } from '@/app/api/coupons/route';
import { POST as redeem } from '@/app/api/coupons/[id]/use/route';
import { couponDeadline } from '@/lib/couponEntitlement';
import { addEvent, addShop, addTicket, hoursFromNow, params, request, sql } from './support/helpers';

const use = (id: string, as: string) => redeem(request(`/api/coupons/${id}/use`, { as }), params(id));
const enter = (eventId: string, user: string) => addTicket(eventId, user, { status: 'used', used_at: hoursFromNow(-1) });

describe('使える人とお店', () => {
  it('入場した人だけが、協賛したお店ごとに1回使える', async () => {
    const event = await addEvent();
    const a = await addShop('お店A', event.id);
    const b = await addShop('お店B', event.id);
    const ticket = await addTicket(event.id, 'U1');
    expect((await use(a.coupon.id, 'U1')).status).toBe(403); // 買っただけ
    sql(`update ticket_orders set status = 'used', used_at = now() where id = '${ticket.id}'`);
    expect((await use(a.coupon.id, 'U1')).status).toBe(200);
    expect((await use(a.coupon.id, 'U1')).status).toBe(409);
    expect((await use(b.coupon.id, 'U1')).status).toBe(200); // はしごできる
  });

  it('同時に押しても、使えるのは1回だけ', async () => {
    const event = await addEvent();
    const shop = await addShop('お店A', event.id);
    await enter(event.id, 'U1');
    const results = await Promise.all(Array.from({ length: 6 }, () => use(shop.coupon.id, 'U1')));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(sql('select count(*) from coupon_uses')).toBe('1');
  });

  it('協賛していないライブの入場・審査前のクーポンでは使えない', async () => {
    const event = await addEvent();
    const other = await addShop('別のライブのお店', (await addEvent()).id);
    const pending = await addShop('審査中のお店', event.id, { review_status: 'pending' });
    await enter(event.id, 'U1');
    expect((await use(other.coupon.id, 'U1')).status).toBe(403);
    expect((await use(pending.coupon.id, 'U1')).status).toBe(404);
    const body = await (await list(request('/api/coupons', { method: 'GET', as: 'U1' }))).json();
    expect(body.coupons).toEqual([]);
  });
});

describe('期限', () => {
  it('ライブの3か月後の同じ日の終わりまで。同じ日がない月は月末', () => {
    expect(couponDeadline('2027-06-20T18:00:00+09:00').toISOString()).toBe('2027-09-20T14:59:59.999Z');
    expect(couponDeadline('2027-11-30T18:00:00+09:00').toISOString()).toBe('2028-02-29T14:59:59.999Z');
    expect(couponDeadline('2027-01-31T23:30:00+09:00').toISOString()).toBe('2027-04-30T14:59:59.999Z');
  });

  it('アプリとデータベースで、期限の日が2年分すべて一致する', () => {
    const rows = sql(`select d, machikippu_follow_end((d + time '18:00') at time zone 'Asia/Tokyo') from (select generate_series('2027-01-01'::date, '2028-12-31', '1 day')::date d) x`);
    for (const row of rows.split('\n')) {
      const [day, end] = row.split('|');
      expect(couponDeadline(`${day}T18:00:00+09:00`).toISOString(), day).toBe(new Date(`${end}T23:59:59.999+09:00`).toISOString());
    }
  });

  it('期限が過ぎたら使えない', async () => {
    const event = await addEvent({ starts_at: hoursFromNow(-24 * 120) });
    const shop = await addShop('お店A', event.id);
    await enter(event.id, 'U1');
    expect((await use(shop.coupon.id, 'U1')).status).toBe(403);
  });
});
