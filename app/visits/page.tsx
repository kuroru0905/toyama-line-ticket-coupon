'use client';

// 見学・体験（LIFF）：上に自分のきっぷ、下に受付中の見学・体験。同じきっぷが2か所に出ないようにする
// 受け取ったきっぷはこの端末にだけ残る
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import TabBar from '@/components/TabBar';
import JobsSwitch from '@/components/JobsSwitch';
import VisitTicket from '@/components/VisitTicket';
import { EVENT_KEY, track, useLiff } from '@/lib/useLiff';
import { fmtDay, receivedVisits, ticketStatus, type ReceivedVisit, type VisitCard, type VisitState } from '@/lib/visitDisplay';

type Mine = { r: ReceivedVisit; state: VisitState; card?: VisitCard };

const LEGAL_SITE = process.env.NEXT_PUBLIC_SPONSOR_SITE_URL || 'https://toyama-sponsor-hub.vercel.app';

// 一覧に載っていないきっぷ（受付終了・中止など）の、今の状態を確かめる
async function stateOf(id: string): Promise<VisitState> {
  try {
    const r = await fetch(`/api/visits/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (r.status === 404) return 'gone';
    return r.ok ? ((await r.json()).state as VisitState) : 'unknown';
  } catch {
    return 'unknown';
  }
}

const firstDay = (m: Mine) => m.card?.slots[0]?.start ?? '9999';
// まだ申し込んでいないものを締切の近い順に、そのあとに連絡ずみを日付の近い順に
function order(a: Mine, b: Mine): number {
  const x = Number(!!a.r.appliedAt) - Number(!!b.r.appliedAt);
  if (x !== 0) return x;
  return a.r.appliedAt ? firstDay(a).localeCompare(firstDay(b)) : (a.card?.applyDeadline ?? '9999').localeCompare(b.card?.applyDeadline ?? '9999');
}

export default function VisitsPage() {
  const liff = useLiff();
  const [visits, setVisits] = useState<VisitCard[] | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    let alive = true;
    const received = receivedVisits();
    // まず端末の控えで出す。状態は読み込めてから直す
    setMine(received.map((r) => ({ r, state: 'unknown' as const, card: r.visit })));
    (async () => {
      let open: VisitCard[] = [];
      try {
        const res = await fetch('/api/visits', { cache: 'no-store' });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error);
        open = j.visits ?? [];
        if (alive) setVisits(open);
      } catch (e) {
        if (alive) setError((e instanceof Error && !(e instanceof TypeError) && e.message) || '見学きっぷを読み込めませんでした。電波の良いところで開き直してください');
      }
      const next = await Promise.all(
        received.map(async (r): Promise<Mine> => {
          const card = open.find((v) => v.id === r.id);
          return card ? { r, state: 'open', card } : { r, state: await stateOf(r.id), card: r.visit };
        }),
      );
      if (alive) setMine(next);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 求人きっぷの「見学・体験を見る」から来たか（クエリは LIFF の初期化後に戻るので、待ってから読む）
  useEffect(() => {
    if (!liff.ready || opened.current) return;
    opened.current = true;
    const e = new URLSearchParams(window.location.search).get('e');
    if (e && /^[0-9a-f-]{36}$/i.test(e)) {
      try {
        sessionStorage.setItem(EVENT_KEY, e);
      } catch {
        // 保存できなくても見るのには困らない
      }
      track({ type: 'open', eventId: e }, liff.idToken);
    }
  }, [liff.ready, liff.idToken]);

  const active = mine.filter((m) => !ticketStatus(m.r, m.state).done).sort(order);
  const done = mine.filter((m) => ticketStatus(m.r, m.state).done);
  const rest = visits?.filter((v) => !mine.some((m) => m.r.id === v.id)) ?? null;

  const mineItem = ({ r, state, card }: Mine) => {
    const st = ticketStatus(r, state);
    const showDeadline = st.tone === 'held' && state !== 'reviewing' && card;
    return (
      <li key={r.id}>
        <Link href={`/visits/${r.id}`} className="vt-link">
          <VisitTicket
            tone={st.tone}
            label={st.label}
            labelNote={st.tone === 'applied' && r.appliedAt ? fmtDay(r.appliedAt) : undefined}
            kind={card?.kind}
            title={card?.title ?? r.title}
            company={card?.company ?? r.company}
            slots={card?.slots}
          >
            <span className="vt-next">
              <span>
                {!st.done && st.tone !== 'off' && <span className="vt-next-label">次にすること</span>}
                {st.next}
                {showDeadline && <span className="vt-next-note">申込は{fmtDay(card.applyDeadline)}まで</span>}
              </span>
              <span className="vt-chevron" aria-hidden>
                ›
              </span>
            </span>
          </VisitTicket>
        </Link>
      </li>
    );
  };

  return (
    <>
      <main className="app jobs">
        <header className="topbar">
          <h1>しごときっぷ</h1>
          <Link href="/settings" className="topbar-link">
            設定
          </Link>
        </header>
        <div className="stack">
          <JobsSwitch active="visits" />
          <p className="muted" style={{ margin: 0 }}>
            登別の企業の職場見学や、社員と話す会です。採用の選考ではなく、参加費は無料です。
          </p>

          {error && <div className="notice danger">{error}</div>}

          {active.length > 0 && (
            <section aria-labelledby="mine-title" className="vt-section">
              <h2 id="mine-title">
                自分のきっぷ<span className="num">{active.length}</span>
              </h2>
              <ul className="vt-list">{active.map(mineItem)}</ul>
            </section>
          )}

          <section aria-labelledby="open-title" className="vt-section">
            <h2 id="open-title">
              受付中の見学・体験{rest && rest.length > 0 && <span className="num">{rest.length}</span>}
            </h2>
            {rest === null && !error && <p className="empty">読み込んでいます…</p>}
            {rest && rest.length === 0 && (
              <p className="empty">{visits && visits.length > 0 ? '受付中のきっぷは、全部受け取りました。' : 'いま受け付けている見学・体験はありません。'}</p>
            )}
            {rest && rest.length > 0 && (
              <>
                <p className="muted vt-how">きっぷを受け取って、企業へ直接申し込みます。申し込みはまちきっぷには届きません。</p>
                <ul className="vt-list">
                  {rest.map((v) => (
                    <li key={v.id}>
                      <Link href={`/visits/${v.id}`} className="vt-link">
                        <VisitTicket tone="blank" kind={v.kind} title={v.title} company={v.company} slots={v.slots} place={v.place}>
                          <span className="vt-next">
                            <span>
                              内容を見て受け取る
                              <span className="vt-next-note">申込は{fmtDay(v.applyDeadline)}まで</span>
                            </span>
                            <span className="vt-chevron" aria-hidden>
                              ›
                            </span>
                          </span>
                        </VisitTicket>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {done.length > 0 && (
            <details className="vt-done">
              <summary>
                終わったきっぷ<span className="num">{done.length}</span>
              </summary>
              <ul className="vt-list">{done.map(mineItem)}</ul>
            </details>
          )}

          {mine.length > 0 && (
            <p className="hint" style={{ margin: 0, textAlign: 'left' }}>
              自分のきっぷは、この端末の中にだけ残ります。
            </p>
          )}
        </div>

        <footer className="footer">
          <a href={`${LEGAL_SITE}/privacy`} target="_blank" rel="noopener noreferrer">
            プライバシーポリシー
          </a>
          <div>まちきっぷ｜外山企画</div>
        </footer>
      </main>
      <TabBar active="jobs" />
    </>
  );
}
