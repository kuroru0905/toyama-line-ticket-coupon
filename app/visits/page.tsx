'use client';

// 見学・体験（LIFF）：受付中の見学きっぷを、日付の近い順に並べる。受け取ったきっぷはこの端末にだけ残る
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import TabBar from '@/components/TabBar';
import JobsSwitch from '@/components/JobsSwitch';
import { EVENT_KEY, track, useLiff } from '@/lib/useLiff';
import { fmtDay, fmtSlot, receivedVisits, removeVisit, type ReceivedVisit, type Slot } from '@/lib/visitDisplay';

type Card = { id: string; company: string; kind: string; title: string; place: string; slots: Slot[]; applyDeadline: string };

const LEGAL_SITE = process.env.NEXT_PUBLIC_SPONSOR_SITE_URL || 'https://toyama-sponsor-hub.vercel.app';

export default function VisitsPage() {
  const liff = useLiff();
  const [visits, setVisits] = useState<Card[] | null>(null);
  const [received, setReceived] = useState<ReceivedVisit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    setReceived(receivedVisits());
    fetch('/api/visits', { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '見学きっぷを読み込めませんでした');
        setVisits(j.visits ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '見学きっぷを読み込めませんでした。電波の良いところで開き直してください'));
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

  return (
    <>
      <main className="app jobs">
        <header className="topbar">
          <h1>見学・体験</h1>
          <Link href="/settings" className="topbar-link">
            設定
          </Link>
        </header>
        <div className="stack">
          <JobsSwitch active="visits" />
          <p className="muted" style={{ margin: 0 }}>
            登別の企業の職場見学や、社員と話す会の案内です。採用の選考ではなく、参加費は無料です。申し込みは企業へ直接届き、まちきっぷには届きません。
          </p>

          {received.length > 0 && (
            <section aria-labelledby="received-title" className="stack">
              <h2 id="received-title" className="job-original-title">
                受け取ったきっぷ
              </h2>
              <ul className="job-list">
                {received.map((v) => (
                  <li key={v.id} className="received-row">
                    <Link href={`/visits/${v.id}`}>
                      <span className="job-company">{v.company}</span>
                      <span className="received-title">{v.title}</span>
                    </Link>
                    <button
                      type="button"
                      className="linkish"
                      aria-label={`「${v.title}」を一覧から消す`}
                      onClick={() => {
                        removeVisit(v.id);
                        setReceived(receivedVisits());
                      }}
                    >
                      消す
                    </button>
                  </li>
                ))}
              </ul>
              <p className="hint" style={{ margin: 0, textAlign: 'left' }}>
                受け取ったきっぷは、この端末の中にだけ残ります。
              </p>
            </section>
          )}

          {error && <div className="notice danger">{error}</div>}
          {visits === null && !error && <p className="empty">読み込んでいます…</p>}
          {visits && visits.length === 0 && <p className="empty">いま受け付けている見学・体験はありません。</p>}
          {visits && visits.length > 0 && (
            <ul className="job-list">
              {visits.map((v) => (
                <li key={v.id}>
                  <Link href={`/visits/${v.id}`} className="job-card">
                    <span className="job-company">{v.company}</span>
                    <span className="job-title">{v.title}</span>
                    <span>
                      {fmtSlot(v.slots[0])}
                      {v.slots.length > 1 && ` ほか${v.slots.length - 1}日程`}
                    </span>
                    <span className="job-meta">
                      <span className="badge">{v.kind}</span>
                      <span>{v.place}</span>
                      <span>申込は{fmtDay(v.applyDeadline)}まで</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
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
