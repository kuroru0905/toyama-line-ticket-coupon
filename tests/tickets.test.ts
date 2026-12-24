// チケット：購入 → 支払いの確定 → 入場
import { describe, expect, it } from 'vitest';
import { POST as checkout } from '@/app/api/tickets/checkout/route';
import { POST as confirm } from '@/app/api/tickets/confirm/route';
import { POST as enter } from '@/app/api/tickets/[id]/use/route';
import { addEvent, addTicket, hoursFromNow, params, request, sql, stripe } from './support/helpers';

const buy = (eventId: string, as?: string) => checkout(request('/api/tickets/checkout', { as, body: { eventId } }));
const finish = (sessionId: string, as: string) => confirm(request('/api/tickets/confirm', { as, body: { sessionId } }));
const use = (id: string, as: string) => enter(request(`/api/tickets/${id}/use`, { as }), params(id));
const sessionOf = async (res: Response) => String((await res.json()).url).split('/').pop()!;
const statuses = () => sql('select status from ticket_orders order by created_at').split('\n').filter(Boolean);

describe('購入から入場まで', () => {
  it('買って、支払って、1回だけ入場できる', async () => {
    const event = await addEvent();
    const res = await buy(event.id, 'U1');
    expect(res.status).toBe(200);
    const session = await sessionOf(res);

    expect((await finish(session, 'U1')).status).toBe(409); // まだ支払っていない
    stripe.pay(session);
    expect((await finish(session, 'U2')).status).toBe(403); // ほかの人は確定できない
    const done = await finish(session, 'U1');
    expect(done.status).toBe(200);
    const { orderId } = await done.json();
    expect((await finish(session, 'U1')).status).toBe(200); // 画面を読み直しても同じ
    expect(statuses()).toEqual(['paid']);

    expect((await use(orderId, 'U2')).status).toBe(404);
    expect((await use(orderId, 'U1')).status).toBe(200);
    expect((await use(orderId, 'U1')).status).toBe(409);
    expect(statuses()).toEqual(['used']);
    expect((await buy(event.id, 'U1')).status).toBe(409); // 1人1枚
  });
});

describe('購入を止めるとき', () => {
  it('ログインしていない人・開演後・中止・発売前は買えない', async () => {
    expect((await buy((await addEvent()).id)).status).toBe(401);
    expect((await buy((await addEvent({ starts_at: hoursFromNow(-1) })).id, 'U1')).status).toBe(409);
    expect((await buy((await addEvent({ cancelled_at: hoursFromNow(-1) })).id, 'U1')).status).toBe(409);
    expect((await buy((await addEvent({ starts_at: hoursFromNow(48), general_sale_start: hoursFromNow(1) })).id, 'U1')).status).toBe(409);
    expect(statuses()).toEqual([]);
  });

  it('同時に買っても、定員を超えて席を押さえない', async () => {
    const event = await addEvent({ capacity: 3 });
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => buy(event.id, `U${i}`)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
  });

  it('決済画面を作れなかったら、押さえた席を戻す', async () => {
    const event = await addEvent({ capacity: 1 });
    stripe.down = true;
    expect((await buy(event.id, 'U1')).status).toBe(500);
    stripe.down = false;
    expect((await buy(event.id, 'U2')).status).toBe(200);
  });
});

describe('入場を止めるとき', () => {
  it('開演3時間前より前・返金済み・異議申し立て中・中止は入場できない', async () => {
    const early = await addTicket((await addEvent({ starts_at: hoursFromNow(3.1) })).id, 'U1');
    expect((await use(early.id, 'U1')).status).toBe(409);
    const ok = await addTicket((await addEvent({ starts_at: hoursFromNow(2.9) })).id, 'U1');
    expect((await use(ok.id, 'U1')).status).toBe(200);

    const event = await addEvent();
    const refunded = await addTicket(event.id, 'U1', { status: 'refunded' });
    expect((await use(refunded.id, 'U1')).status).toBe(409);
    const disputed = await addTicket(event.id, 'U2', { disputed_at: hoursFromNow(-1) });
    expect((await use(disputed.id, 'U2')).status).toBe(409);
    const cancelled = await addTicket((await addEvent({ cancelled_at: hoursFromNow(-1) })).id, 'U3');
    expect((await use(cancelled.id, 'U3')).status).toBe(409);
  });
});
