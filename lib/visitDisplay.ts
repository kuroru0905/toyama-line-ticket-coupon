// 見学きっぷ：画面側の共通処理（日時の書き方・受け取ったきっぷの保存）
// 受け取ったきっぷは、この端末の中（localStorage）にだけ置く。サーバーには送らない
export type Slot = { start: string; end: string };
export type ReceivedVisit = { id: string; title: string; company: string };

const TZ = { timeZone: 'Asia/Tokyo' } as const;
export function fmtSlot(s: Slot): string {
  const day = new Date(s.start).toLocaleDateString('ja-JP', { ...TZ, month: 'numeric', day: 'numeric', weekday: 'short' });
  const t = (iso: string) => new Date(iso).toLocaleTimeString('ja-JP', { ...TZ, hour: 'numeric', minute: '2-digit' });
  const min = Math.round((new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000);
  return `${day} ${t(s.start)}〜${t(s.end)}（${min >= 60 ? `${Math.floor(min / 60)}時間` : ''}${min % 60 ? `${min % 60}分` : ''}）`;
}
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('ja-JP', { ...TZ, month: 'numeric', day: 'numeric', weekday: 'short' });

const KEY = 'machikippu-received-visits';

export function receivedVisits(): ReceivedVisit[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((v): v is ReceivedVisit => !!v && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.company === 'string');
  } catch {
    return [];
  }
}

function save(list: ReceivedVisit[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // 保存できない端末でも、開いている間は使える
  }
}
export function receiveVisit(v: ReceivedVisit) {
  save([{ id: v.id, title: v.title, company: v.company }, ...receivedVisits().filter((x) => x.id !== v.id)]);
}
export function removeVisit(id: string) {
  save(receivedVisits().filter((x) => x.id !== id));
}
