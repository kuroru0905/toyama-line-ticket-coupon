'use client';

// 見学きっぷの詳細（LIFF）：内容を読む → きっぷを受け取る → 企業へ直接申し込む
// ・受け取ったことはこの端末にだけ残す。名前や連絡先は聞かない
// ・申し込みの連絡は、若者のメール・電話・ブラウザから企業へ直接行く
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import TabBar from '@/components/TabBar';
import { EVENT_KEY, openOutside, track, useLiff } from '@/lib/useLiff';
import { fmtDay, fmtSlot, receivedVisits, receiveVisit, type Slot } from '@/lib/visitDisplay';

type Visit = {
  id: string;
  company: string;
  kind: string;
  title: string;
  place: string;
  slots: Slot[];
  applyDeadline: string;
  description: string;
  capacityNote: string;
  belongings: string;
  transportNote: string;
  safetyNote: string;
  applyMethod: 'url' | 'email' | 'phone';
  applyTarget: string;
};

const STATE_TEXT: Record<string, string> = {
  closed: 'この見学きっぷは受付を終了しました',
  ended: 'この見学きっぷは終了しました',
  cancelled: 'この見学きっぷは中止になりました',
  reviewing: 'この見学きっぷは、企業が内容を直しているところです',
};
const APPLY_LABEL: Record<Visit['applyMethod'], string> = {
  email: '企業にメールで申し込む',
  url: '企業の申込ページを開く',
  phone: '企業に電話で申し込む',
};
// 困ったときの窓口（プライバシーポリシーに載せているものと同じ）
const SUPPORT_EMAIL = 'shyuucham0905@gmail.com';

// 申込先を開くリンク。形が正しくないものは開かない
function applyHref(v: Visit): string | null {
  const t = v.applyTarget.trim();
  if (v.applyMethod === 'url') return /^https?:\/\/[^\s]+$/i.test(t) ? t : null;
  if (v.applyMethod === 'email') {
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(t)) return null;
    const body = [`${v.company} ご担当者様`, '', `まちきっぷの見学きっぷ「${v.title}」に申し込みます。`, '', '希望の日時：', 'お名前：', '聞きたいこと（あれば）：', ''].join('\r\n');
    return `mailto:${t}?subject=${encodeURIComponent(`見学きっぷ「${v.title}」の申し込み`)}&body=${encodeURIComponent(body)}`;
  }
  const tel = t.replace(/[^\d+]/g, '');
  return /^\+?\d{10,13}$/.test(tel) ? `tel:${tel}` : null;
}

function eventId(): string | null {
  try {
    return sessionStorage.getItem(EVENT_KEY);
  } catch {
    return null;
  }
}

export default function VisitDetailPage({ params }: { params: { id: string } }) {
  const liff = useLiff();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const viewed = useRef(false);
  const ticketRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setReceived(receivedVisits().some((v) => v.id === params.id));
    fetch(`/api/visits/${encodeURIComponent(params.id)}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '見学きっぷを読み込めませんでした');
        setState(j.state);
        if (j.state === 'open') setVisit(j.visit);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '見学きっぷを読み込めませんでした'));
  }, [params.id]);

  // 詳細を開いた（1回だけ記録）
  useEffect(() => {
    if (!liff.ready || !visit || viewed.current) return;
    viewed.current = true;
    track({ type: 'view', visitId: visit.id, eventId: eventId() }, liff.idToken);
  }, [liff.ready, liff.idToken, visit]);

  const receive = () => {
    if (!visit) return;
    receiveVisit(visit);
    setReceived(true);
    // 出てきたきっぷに画面と読み上げの位置を移す
    window.setTimeout(() => ticketRef.current?.focus(), 0);
  };

  const apply = () => {
    if (!visit) return;
    const href = applyHref(visit);
    if (!href) {
      setError('申込先の情報が正しくないため開けませんでした。お手数ですが、下の相談窓口から知らせてください。');
      return;
    }
    track({ type: 'apply_click', visitId: visit.id, eventId: eventId() }, liff.idToken);
    openOutside(href);
  };

  const rows: [string, string][] = visit
    ? (
        [
          ['内容', visit.description],
          ['日時', visit.slots.map(fmtSlot).join('\n')],
          ['場所', visit.place],
          ['参加費', '無料'],
          ['交通費', visit.transportNote],
          ['持ち物・服装', visit.belongings],
          ['定員の目安', visit.capacityNote],
          ['安全のための条件', visit.safetyNote],
          ['申込締切', fmtDay(visit.applyDeadline)],
        ] as [string, string][]
      ).filter(([, v]) => v.trim())
    : [];

  return (
    <>
      <main className="app jobs">
        <div className="back-row">
          <Link href="/visits">‹ 見学・体験の一覧へ</Link>
        </div>

        {error && <div className="notice danger">{error}</div>}
        {!state && !error && <p className="empty">読み込んでいます…</p>}

        {state && state !== 'open' && (
          <div className="stack">
            <div className="notice warn">
              <strong>{STATE_TEXT[state] ?? STATE_TEXT.ended}</strong>
              {received ? 'すでに申し込んでいるときは、企業へ直接確かめてください。' : 'ほかの見学・体験は一覧から見られます。'}
            </div>
            <Link href="/visits" className="btn secondary">
              見学・体験の一覧を見る
            </Link>
          </div>
        )}

        {visit && (
          <article className="stack job-detail">
            <div>
              <div className="job-meta">
                <span className="badge">{visit.kind}</span>
              </div>
              <h1 className="job-detail-title">{visit.title}</h1>
              <div className="job-company">{visit.company}</div>
            </div>

            <dl className="job-dl">
              {rows.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>

            <section className="easy-summary" aria-labelledby="visit-notes">
              <h2 id="visit-notes">申し込む前に</h2>
              <ul>
                <li>採用の選考ではありません。履歴書はいりません。</li>
                <li>18歳未満の方は、保護者の同意を得てから申し込んでください。</li>
                <li>学校の許可がいるかどうかは、自分の学校に確かめてください。</li>
              </ul>
            </section>

            {!received ? (
              <button type="button" className="btn" onClick={receive}>
                見学きっぷを受け取る
              </button>
            ) : (
              <section className="visit-ticket" aria-label="受け取った見学きっぷ" ref={ticketRef} tabIndex={-1}>
                <div className="visit-ticket-main">
                  <span className="visit-ticket-label">見学きっぷ</span>
                  <strong>{visit.title}</strong>
                  <span>{visit.company}</span>
                  <span>
                    {fmtSlot(visit.slots[0])}
                    {visit.slots.length > 1 && ` ほか${visit.slots.length - 1}日程`}
                  </span>
                </div>
                <div className="visit-ticket-stub">
                  <p>まだ申し込みは終わっていません。希望の日時を企業へ直接伝えてください。</p>
                  <button type="button" className="btn" onClick={apply}>
                    {APPLY_LABEL[visit.applyMethod]}
                  </button>
                  <p className="visit-target">申込先：{visit.applyTarget}</p>
                </div>
              </section>
            )}
            <p className="hint" style={{ margin: 0 }}>
              申し込みは{visit.company}へ直接届きます（まちきっぷには届きません）。
            </p>

            <p className="hint" style={{ margin: 0 }}>
              内容が違う・困ったことがあったときは、まちきっぷ運営へ：
              <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`見学きっぷ「${visit.title}」について`)}`}>{SUPPORT_EMAIL}</a>
            </p>
          </article>
        )}

        <footer className="footer">
          <div>まちきっぷ｜外山企画</div>
        </footer>
      </main>
      <TabBar active="jobs" />
    </>
  );
}
