'use client';

// 求人ページ（LIFF）：公開中の求人をジャンルごとにすべて並べる。求人が0件のジャンルは出さない
// 求人きっぷのリンク（?e=ライブのID）から開かれたら、そのライブの案内から来たことを記録する（LINEの中でログイン済みのときだけ）
// LINEの外で開かれても見られる
// AIの3行要約があるカードには要約を出す（タップで詳細へ。詳細ではAIの要約と企業が書いた原文の両方を読める）
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import TabBar from '@/components/TabBar';
import JobsSwitch from '@/components/JobsSwitch';
import { EVENT_KEY, track, useLiff } from '@/lib/useLiff';

type Card = { id: string; imageUrl: string | null; company: string; title: string; location: string; employment_type: string; summary: string | null };
type Genre = { id: string; name: string; jobs: Card[] };

const LEGAL_SITE = process.env.NEXT_PUBLIC_SPONSOR_SITE_URL || 'https://toyama-sponsor-hub.vercel.app';

export default function JobsPage() {
  const liff = useLiff();
  const [genres, setGenres] = useState<Genre[] | null>(null);
  const [noticeNo, setNoticeNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    fetch('/api/jobs', { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '求人を読み込めませんでした');
        setGenres(j.genres ?? []);
        setNoticeNo(j.noticeNo ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '求人を読み込めませんでした。電波の良いところで開き直してください'));
  }, []);

  // 求人きっぷから来たか（liff.line.me 経由のクエリは LIFF の初期化後に戻るので、初期化を待って読む）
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
          <h1>しごときっぷ</h1>
          <Link href="/settings" className="topbar-link">
            設定
          </Link>
        </header>
        <div className="stack">
          <JobsSwitch active="jobs" />
          <p className="muted" style={{ margin: 0 }}>
            登別の会社を、応募する前に知るためのきっぷです。気になることは、名前を出さずに質問できます。
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            応募は「応募する」から企業へ直接連絡します。応募の内容はまちきっぷには届きません。「AIの要約」はAIが作った短いまとめです。正確な内容は、詳細ページの企業が書いた文章で確かめてください。
          </p>

          {error && <div className="notice danger">{error}</div>}
          {genres === null && !error && <p className="empty">読み込んでいます…</p>}
          {genres && genres.length === 0 && <p className="empty">いま載っている求人はありません。地元企業の求人が載ったら、ここにジャンルごとに並びます。</p>}

          {genres && genres.length > 1 && (
            <nav className="chips" aria-label="ジャンル">
              {genres.map((g) => (
                <a key={g.id} href={`#genre-${g.id}`} className="chip">
                  {g.name}
                  <span className="num">{g.jobs.length}</span>
                </a>
              ))}
            </nav>
          )}

          {genres?.map((g) => (
            <section key={g.id} id={`genre-${g.id}`} className="job-genre" aria-labelledby={`h-${g.id}`}>
              <h2 id={`h-${g.id}`}>{g.name}</h2>
              <ul className="job-list">
                {g.jobs.map((j) => (
                  <li key={j.id}>
                    <Link href={`/jobs/${j.id}`} className={`job-card ${j.imageUrl ? 'has-image' : ''}`}>
                      {j.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={j.imageUrl} alt="" className="job-card-image" loading="lazy" decoding="async" />
                      )}
                      <span className="job-company">{j.company}</span>
                      <span className="job-title">{j.title}</span>
                      {j.summary && (
                        <span className="job-card-summary">
                          <span className="ai-label">AIの要約</span>
                          {j.summary.split('\n').map((line, i) => (
                            <span key={i} className="job-card-summary-line">
                              {line}
                            </span>
                          ))}
                        </span>
                      )}
                      <span className="job-meta">
                        <span className="badge">{j.employment_type}</span>
                        <span>{j.location}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <footer className="footer">
          {noticeNo && <div>特定募集情報等提供事業 届出番号：{noticeNo}</div>}
          <Link href="/settings">求人のお知らせの設定</Link>
          {'　'}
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
