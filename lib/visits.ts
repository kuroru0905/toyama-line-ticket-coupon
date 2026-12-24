// 見学きっぷ（若者向け）の共通処理
// ・申し込みは若者から企業へ直接。申込者の情報は受け取らない・持たない
// ・出すのは運営が公開したきっぷだけ。年齢や属性で見せる中身を変えない
// ・「受付終了」「終了」は申込締切と最後の日程から、見るたびに計算する
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from '@/lib/jobs';

export type VisitSlot = { start: string; end: string };
export type VisitCard = { id: string; company: string; kind: string; title: string; place: string; slots: VisitSlot[]; applyDeadline: string };
export type VisitDetail = VisitCard & {
  description: string;
  capacityNote: string;
  belongings: string;
  transportNote: string;
  safetyNote: string;
  applyMethod: 'url' | 'email' | 'phone';
  applyTarget: string;
};
// open 受付中／closed 受付終了／ended 終了／cancelled 中止／reviewing 直して確認中
export type VisitState = 'open' | 'closed' | 'ended' | 'cancelled' | 'reviewing';

const KIND: Record<string, string> = { tour: '職場見学', talk: '社員と話す会', trial: '1日体験', other: 'その他' };

type Row = {
  id: string;
  sponsor_id: string;
  kind: string;
  title: string;
  description: string;
  slots: VisitSlot[];
  place_type: 'onsite' | 'online';
  place: string;
  capacity_note: string;
  belongings: string;
  transport_note: string;
  safety_note: string;
  apply_deadline: string | null;
  apply_method: VisitDetail['applyMethod'];
  apply_target: string;
  status: string;
  published_at: string | null;
};

// スポンサーサイトの lib/visitRules.ts の visitPhase と同じ決まり
function phase(v: Row): 'open' | 'closed' | 'ended' {
  const now = Date.now();
  if (Math.max(0, ...v.slots.map((s) => new Date(s.end).getTime())) <= now) return 'ended';
  if (!v.apply_deadline || new Date(v.apply_deadline).getTime() <= now) return 'closed';
  return 'open';
}
const upcoming = (v: Row) => v.slots.filter((s) => new Date(s.start).getTime() > Date.now());

// 企業協賛の契約中（フォロー期間中）の会社の名前。期間が終わった会社のきっぷは出さない
async function activeCompanies(db: SupabaseClient, sponsorIds: string[]): Promise<Record<string, string>> {
  const ids = Array.from(new Set(sponsorIds));
  if (ids.length === 0) return {};
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const [s, x] = await Promise.all([
    db.from('sponsors').select('id, display_name').in('id', ids).eq('tier', 'corporate').eq('status', 'active'),
    db.from('event_sponsorships').select('sponsor_id').in('sponsor_id', ids).eq('tier', 'corporate').eq('status', 'paid').gte('follow_end_date', today),
  ]);
  if (s.error) throw s.error;
  if (x.error) throw x.error;
  const paid = new Set((x.data ?? []).map((r) => r.sponsor_id as string));
  return Object.fromEntries((s.data ?? []).filter((r) => paid.has(r.id as string)).map((r) => [r.id as string, r.display_name as string]));
}

const toCard = (v: Row, company: string): VisitCard => ({
  id: v.id,
  company,
  kind: KIND[v.kind] ?? KIND.other,
  title: v.title,
  place: v.place_type === 'online' ? `オンライン${v.place ? `（${v.place}）` : ''}` : v.place,
  slots: upcoming(v),
  applyDeadline: v.apply_deadline as string,
});

// 受付中の見学きっぷ（次の日程が近い順）
export async function listOpenVisits(db: SupabaseClient): Promise<VisitCard[]> {
  const { data, error } = await db.from('workplace_visits').select('*').eq('status', 'published').gt('apply_deadline', new Date().toISOString());
  if (error) throw error;
  const rows = ((data ?? []) as Row[]).filter((v) => phase(v) === 'open' && upcoming(v).length > 0);
  const names = await activeCompanies(db, rows.map((v) => v.sponsor_id));
  return rows
    .filter((v) => names[v.sponsor_id] !== undefined)
    .map((v) => toCard(v, names[v.sponsor_id]))
    .sort((a, b) => new Date(a.slots[0].start).getTime() - new Date(b.slots[0].start).getTime());
}

// 見学きっぷの詳細。受付中でないものは状態だけ返す（中身と申込先は返さない）
export async function getVisit(db: SupabaseClient, id: string): Promise<{ state: 'open'; visit: VisitDetail } | { state: Exclude<VisitState, 'open'> } | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from('workplace_visits').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  const v = data as Row | null;
  // 一度も公開されていないきっぷは、無いものとして扱う
  if (!v || !v.published_at) return null;
  if (v.status === 'cancelled') return { state: 'cancelled' };
  if (v.status !== 'published') return { state: 'reviewing' };
  const p = phase(v);
  if (p !== 'open') return { state: p };
  if (upcoming(v).length === 0) return { state: 'closed' };
  const company = (await activeCompanies(db, [v.sponsor_id]))[v.sponsor_id];
  if (company === undefined) return { state: 'ended' };
  return {
    state: 'open',
    visit: {
      ...toCard(v, company),
      description: v.description,
      capacityNote: v.capacity_note,
      belongings: v.belongings,
      transportNote: v.transport_note,
      safetyNote: v.safety_note,
      applyMethod: v.apply_method,
      applyTarget: v.apply_target,
    },
  };
}
