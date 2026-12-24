import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// ---- データベース ----
export function sql(query: string): string {
  return execFileSync('psql', [process.env.TEST_LOCAL_DATABASE_URL!, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', query], { encoding: 'utf8' }).trim();
}

export function resetDb() {
  sessions.clear();
  stripe.down = false;
  sql(`set client_min_messages = warning; do $$ declare t text; begin
    for t in select tablename from pg_tables where schemaname = 'public' loop execute format('truncate table public.%I cascade', t); end loop;
  end $$`);
}

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, 'test-service-role', { auth: { persistSession: false, autoRefreshToken: false } });

async function insert(table: string, row: Record<string, unknown>) {
  const { data, error } = await db().from(table).insert(row).select('*').single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as Record<string, any>;
}

export const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

export const addEvent = (over: Record<string, unknown> = {}) =>
  insert('live_events', { title: 'テスト公演', venue: 'テスト会場', starts_at: hoursFromNow(1), price_jpy: 500, capacity: 10, ...over });

export const addTicket = (eventId: string, user: string, over: Record<string, unknown> = {}) =>
  insert('ticket_orders', { event_id: eventId, line_user_id: user, amount_jpy: 500, status: 'paid', ...over });

export async function addShop(name: string, eventId: string | null, over: Record<string, unknown> = {}) {
  const sponsor = await insert('sponsors', { tier: 'store', applicant_name: 'テスト', display_name: name, email: 'shop@example.com', status: 'active' });
  if (eventId) {
    await insert('event_sponsorships', {
      sponsor_id: sponsor.id, event_id: eventId, tier: 'store', amount_jpy: 10000, status: 'paid', payment_method: 'card', follow_end_date: '2000-01-01',
    });
  }
  const coupon = await insert('sponsor_coupons', { sponsor_id: sponsor.id, shop_name: name, benefit_title: '焼き鳥1本', benefit_detail: '会計のときに見せる', ...over });
  return { sponsor, coupon };
}

export async function addJob(over: Record<string, unknown> = {}) {
  const sponsor = await insert('sponsors', { tier: 'corporate', applicant_name: 'テスト', display_name: 'テスト株式会社', email: 'company@example.com', status: 'active' });
  const genre = await insert('job_genres', { name: `仕事${randomUUID().slice(0, 8)}` });
  return insert('job_postings', {
    sponsor_id: sponsor.id, genre_id: genre.id, title: '製造スタッフ', employment_type: '正社員', description: '食品の加工', location: '登別市',
    wage: '月給20万円', status: 'published', published_at: hoursFromNow(-1), expires_at: hoursFromNow(24), ...over,
  });
}

// ---- LINE と Stripe の模擬 ----
type Session = { id: string; url: string; payment_status: 'paid' | 'unpaid'; status: string; metadata: Record<string, string>; amount_total: number };
const sessions = new Map<string, Session>();
export const stripe = {
  down: false,
  pay(id: string) {
    sessions.get(id)!.payment_status = 'paid';
  },
};

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

export function fakeOutside(url: string, init?: RequestInit): Response {
  if (url === 'https://api.line.me/oauth2/v2.1/verify') {
    const token = new URLSearchParams(String(init?.body)).get('id_token') ?? '';
    return token.startsWith('user:') ? json({ sub: token.slice(5), name: 'テストさん' }) : json({ error: 'invalid_request' }, 400);
  }
  if (url.startsWith('https://api.stripe.com/v1/checkout/sessions')) {
    if (stripe.down) return json({ error: { message: 'down' } }, 500);
    if (init?.method === 'POST') {
      const p = new URLSearchParams(String(init.body));
      const id = `cs_${randomUUID()}`;
      const s: Session = {
        id, url: `https://checkout.stripe.com/${id}`, payment_status: 'unpaid', status: 'open',
        metadata: { order_id: p.get('metadata[order_id]')! }, amount_total: Number(p.get('line_items[0][price_data][unit_amount]')),
      };
      sessions.set(id, s);
      return json(s);
    }
    const s = sessions.get(decodeURIComponent(url.split('/').pop()!));
    return s ? json(s) : json({ error: { message: 'No such session' } }, 404);
  }
  throw new Error(`テストで用意していない通信です：${init?.method ?? 'GET'} ${url}`);
}

// ---- APIの呼び出し ----
export const request = (path: string, opts: { method?: string; as?: string; body?: unknown } = {}) =>
  new Request(`http://localhost${path}`, {
    method: opts.method ?? 'POST',
    headers: { 'content-type': 'application/json', ...(opts.as ? { authorization: `Bearer user:${opts.as}` } : {}) },
    ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
  });
export const params = (id: string) => ({ params: Promise.resolve({ id }) });
