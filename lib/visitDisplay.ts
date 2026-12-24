// 見学きっぷ：画面側の共通処理（日時の書き方・受け取ったきっぷの保存・今の段階）
// 受け取ったきっぷと「連絡した」の印は、この端末の中（localStorage）にだけ置く。サーバーには送らない
export type Slot = { start: string; end: string };
export type VisitCard = { id: string; company: string; kind: string; title: string; place: string; slots: Slot[]; applyDeadline: string };
export type Visit = VisitCard & {
  description: string;
  capacityNote: string;
  belongings: string;
  transportNote: string;
  safetyNote: string;
  applyMethod: 'url' | 'email' | 'phone';
  applyTarget: string;
};
// サーバーが返す状態（gone はページが無い、unknown は読み込めなかった）
export type VisitState = 'open' | 'closed' | 'ended' | 'cancelled' | 'reviewing' | 'gone' | 'unknown';

export type ReceivedVisit = {
  id: string;
  title: string;
  company: string;
  // 受け取ったときの内容の控え。受付が終わったあとも、日時・場所・持ち物を見返せるようにする（前の版で受け取ったきっぷには無い）
  visit?: Visit;
  openedAt?: string; // 申込先を開いた
  appliedAt?: string; // 本人が「連絡した」を押した
};

const TZ = { timeZone: 'Asia/Tokyo' } as const;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('ja-JP', { ...TZ, hour: 'numeric', minute: '2-digit' });
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('ja-JP', { ...TZ, month: 'numeric', day: 'numeric', weekday: 'short' });
export function fmtSlotTime(s: Slot): string {
  const min = Math.round((new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000);
  return `${fmtTime(s.start)}〜${fmtTime(s.end)}（${min >= 60 ? `${Math.floor(min / 60)}時間` : ''}${min % 60 ? `${min % 60}分` : ''}）`;
}

const KEY = 'machikippu-received-visits';

// 端末の控えが壊れていても画面が落ちないよう、形を全部確かめる
const TEXT_KEYS = ['id', 'company', 'kind', 'title', 'place', 'description', 'capacityNote', 'belongings', 'transportNote', 'safetyNote', 'applyTarget'] as const;
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
function isVisit(v: unknown): v is Visit {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    TEXT_KEYS.every((k) => typeof o[k] === 'string') &&
    ['url', 'email', 'phone'].includes(o.applyMethod as string) &&
    isIso(o.applyDeadline) &&
    Array.isArray(o.slots) &&
    o.slots.length > 0 &&
    o.slots.every((s) => isIso(s?.start) && isIso(s?.end))
  );
}

export function receivedVisits(): ReceivedVisit[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter((v): v is ReceivedVisit => !!v && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.company === 'string')
      .map((v) => ({
        id: v.id,
        title: v.title,
        company: v.company,
        visit: isVisit(v.visit) ? v.visit : undefined,
        openedAt: isIso(v.openedAt) ? v.openedAt : undefined,
        appliedAt: isIso(v.appliedAt) ? v.appliedAt : undefined,
      }));
  } catch {
    return [];
  }
}

function save(list: ReceivedVisit[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
    return true;
  } catch {
    // 保存できない端末でも、開いている間は使える
    return false;
  }
}
// 受け取る。保存できたかを返す
export function receiveVisit(visit: Visit): boolean {
  return save([{ id: visit.id, title: visit.title, company: visit.company, visit }, ...receivedVisits().filter((x) => x.id !== visit.id)]);
}
export function patchReceived(id: string, patch: Partial<Omit<ReceivedVisit, 'id'>>) {
  save(receivedVisits().map((x) => (x.id === id ? { ...x, ...patch } : x)));
}
export function removeVisit(id: string) {
  save(receivedVisits().filter((x) => x.id !== id));
}

// ===== きっぷの見た目と「次にすること」 =====
// held 受け取った（青）／applied 連絡した（青＋判子）／off もう使えない（灰）
export type TicketTone = 'held' | 'applied' | 'off';
export type TicketStatus = { tone: TicketTone; label: string; next: string; done: boolean };

const OFF: Partial<Record<VisitState, [string, string]>> = {
  closed: ['受付終了', '申し込みの受付は終わりました'],
  ended: ['終了', 'この見学・体験は終わりました'],
  cancelled: ['中止', '中止になりました'],
  gone: ['掲載終了', 'ページがなくなりました'],
};

// done：もう見返すだけのきっぷ（一覧では「終わったきっぷ」にまとめる）
export function ticketStatus(r: ReceivedVisit, state: VisitState): TicketStatus {
  const applied = !!r.appliedAt;
  // 申し込んだ人には、中止を目立つ場所で知らせる
  if (state === 'cancelled' && applied) return { tone: 'off', label: '中止', next: '中止になりました。くわしくは企業に確かめてください', done: false };
  if (applied && state !== 'ended' && state !== 'gone') {
    return {
      tone: 'applied',
      label: '連絡ずみ',
      next: state === 'reviewing' ? '企業が内容を直しています。日時と場所を企業に確かめてください' : '企業からの返事を待つ',
      done: false,
    };
  }
  const off = OFF[state];
  if (off) return { tone: 'off', label: off[0], next: off[1], done: true };
  if (state === 'reviewing') return { tone: 'held', label: '内容の変更中', next: '企業が内容を直しています。もう少し待ってください', done: false };
  if (r.openedAt) return { tone: 'held', label: '申し込みの途中', next: '連絡が終わったら「連絡した」を押す', done: false };
  return { tone: 'held', label: '申し込みはまだ', next: '企業に直接申し込む', done: false };
}
