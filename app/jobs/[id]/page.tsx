'use client';

// 求人の詳細（LIFF）：全項目・掲載日／最終更新日／掲載終了日・「応募する」・「内容が違う」の知らせ・届出番号
// 掲載を終えた求人は「この求人は掲載を終了しました」と出す
// やさしい求人：上にAIの3行要約、その下に企業が書いた原文をそのまま出す
// ききたいこと：公開済みの質問と回答、匿名の質問フォーム
//   読み方は「AI解説モード」（原文の難しい言葉に下線、タップで解説）と「解説なしモード」（要約と原文だけ）を切り替えられる
import React, { useEffect, useRef, useState, use } from 'react';
import Link from 'next/link';
import TabBar from '@/components/TabBar';
import GlossaryText, { type GlossaryItem } from '@/components/GlossaryText';
import JobQuestions, { type PublishedQuestion } from '@/components/JobQuestions';
import { EVENT_KEY, openOutside, track, useLiff } from '@/lib/useLiff';
import { useJobViewMode } from '@/lib/useJobViewMode';

type Job = {
  id: string;
  imageUrl: string | null;
  company: string;
  genre: string;
  title: string;
  employment_type: string;
  description: string;
  location: string;
  wage: string;
  working_hours: string;
  holidays: string;
  requirements: string;
  age_condition: 'none' | 'youth_regular_upper_limit';
  age_upper_limit: number | null;
  age_reason: string | null;
  apply_method: 'url' | 'email' | 'phone';
  apply_target: string;
  published_at: string | null;
  content_updated_at: string | null;
  expires_at: string | null;
  summary: string | null;
  glossary: GlossaryItem[];
};

// rows のうち、企業が書いた原文の行（年齢の行はまちきっぷが作る文なので解説を付けない）
const ORIGINAL_ROWS = 6;

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric' }) : '—';

const APPLY_LABEL: Record<Job['apply_method'], string> = {
  url: '応募する（応募ページを開く）',
  email: '応募する（メールを書く）',
  phone: '応募する（電話をかける）',
};

function eventIdFromSession(): string | null {
  try {
    return sessionStorage.getItem(EVENT_KEY);
  } catch {
    return null;
  }
}

export default function JobDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const liff = useLiff();
  const [job, setJob] = useState<Job | null>(null);
  const [closed, setClosed] = useState(false);
  const [noticeNo, setNoticeNo] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PublishedQuestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const viewed = useRef(false);
  const view = useJobViewMode(liff.ready, liff.idToken);

  // 「内容が違う」フォーム
  const [reportOpen, setReportOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState(''); // ボット避け（画面には出さない）
  const [sending, setSending] = useState(false);
  const [reportResult, setReportResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch(`/api/jobs/${encodeURIComponent(params.id)}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '求人を読み込めませんでした');
        setNoticeNo(j.noticeNo ?? null);
        setQuestions(Array.isArray(j.questions) ? j.questions : []);
        if (j.closed) setClosed(true);
        else setJob(j.job);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '求人を読み込めませんでした'));
  }, [params.id]);

  // 詳細を開いた（1回だけ記録）
  useEffect(() => {
    if (!liff.ready || !job || viewed.current) return;
    viewed.current = true;
    track({ type: 'view', postingId: job.id, eventId: eventIdFromSession() }, liff.idToken);
  }, [liff.ready, liff.idToken, job]);

  // 応募先を開く。形が正しくないもの（http/https 以外のURL、宛先を足せるメールなど）は開かない
  const applyHref = (j: Job): string | null => {
    const t = j.apply_target.trim();
    if (j.apply_method === 'url') return /^https?:\/\/[^\s]+$/i.test(t) ? t : null;
    if (j.apply_method === 'email') {
      if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(t)) return null;
      return `mailto:${t}?subject=${encodeURIComponent(`求人「${j.title}」への応募`)}`;
    }
    const tel = t.replace(/[^\d+]/g, '');
    return /^\+?\d{10,13}$/.test(tel) ? `tel:${tel}` : null;
  };

  const apply = () => {
    if (!job) return;
    const href = applyHref(job);
    if (!href) {
      setReportResult({ ok: false, text: '応募先の情報が正しくないため開けませんでした。お手数ですが「内容が違う」から知らせてください。' });
      return;
    }
    track({ type: 'apply_click', postingId: job.id, eventId: eventIdFromSession() }, liff.idToken);
    openOutside(href);
  };

  const sendReport = async () => {
    if (!job || !message.trim()) return;
    setSending(true);
    setReportResult(null);
    try {
      const res = await fetch(`/api/jobs/${job.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(liff.idToken ? { Authorization: `Bearer ${liff.idToken}` } : {}) },
        body: JSON.stringify({ message, contact, website }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || '送れませんでした');
      setReportResult({ ok: true, text: '知らせてくれてありがとうございます。運営が内容を確かめます。' });
      setMessage('');
      setContact('');
      setReportOpen(false);
    } catch (e) {
      setReportResult({ ok: false, text: e instanceof Error ? e.message : '送れませんでした' });
    } finally {
      setSending(false);
    }
  };

  const rows: [string, string][] = job
    ? [
        ['仕事内容', job.description],
        ['勤務地', job.location],
        ['給与', job.wage],
        ['勤務時間', job.working_hours],
        ['休日', job.holidays],
        ['応募資格', job.requirements || '特になし'],
        [
          '年齢',
          job.age_condition === 'none'
            ? '年齢不問'
            : `${job.age_upper_limit}歳以下（${job.age_reason ?? '長期勤続によるキャリア形成を図るため、若年者を正社員で募集'}）`,
        ],
      ]
    : [];

  // 言葉の解説があるときだけ、読み方の切り替えを出す
  const explainable = !!job && job.glossary.length > 0;

  return (
    <>
      <main className="app jobs">
        <div className="back-row">
          <Link href="/jobs">‹ 求人の一覧へ</Link>
        </div>

        {error && <div className="notice danger">{error}</div>}
        {!job && !closed && !error && <p className="empty">読み込んでいます…</p>}

        {closed && (
          <div className="stack">
            <div className="notice warn">
              <strong>この求人は掲載を終了しました</strong>
              ほかの求人は一覧から見られます。
            </div>
            <Link href="/jobs" className="btn secondary">
              求人の一覧を見る
            </Link>
          </div>
        )}

        {job && (
          <article className="stack job-detail">
            {job.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={job.imageUrl} alt={`${job.company}の求人の写真`} className="job-detail-image" decoding="async" />
            )}
            <div>
              <div className="job-meta">
                <span className="badge">{job.genre}</span>
                <span className="badge">{job.employment_type}</span>
              </div>
              <h1 className="job-detail-title">{job.title}</h1>
              <div className="job-company">{job.company}</div>
            </div>

            {job.summary && (
              <section className="easy-summary" aria-labelledby="easy-summary-title">
                <h2 id="easy-summary-title">
                  <span className="ai-label">AIの要約</span>
                  この求人を3行で
                </h2>
                <ul>
                  {job.summary.split('\n').map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                <p className="easy-note">AIによる要約です。正確な内容は下の原文（企業が書いた文章）で確かめてください。</p>
              </section>
            )}

            {explainable && (
              <div className="view-mode" role="radiogroup" aria-label="読み方">
                <button
                  type="button"
                  role="radio"
                  aria-checked={view.mode === 'explain'}
                  className={view.mode === 'explain' ? 'on' : ''}
                  disabled={view.saving}
                  onClick={() => view.setMode('explain')}
                >
                  AI解説モード
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={view.mode === 'plain'}
                  className={view.mode === 'plain' ? 'on' : ''}
                  disabled={view.saving}
                  onClick={() => view.setMode('plain')}
                >
                  解説なしモード
                </button>
              </div>
            )}
            {explainable && view.mode === 'explain' && (
              <p className="hint" style={{ margin: 0, textAlign: 'left' }}>
                下線の言葉をタップすると、AIの解説が出ます。
              </p>
            )}
            {view.error && <div className="notice danger">{view.error}</div>}

            {(job.summary || explainable) && <h2 className="job-original-title">求人の内容（企業が書いた原文）</h2>}
            <dl className="job-dl">
              {rows.map(([k, v], i) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    {explainable && view.mode === 'explain' && i < ORIGINAL_ROWS ? (
                      <GlossaryText text={v} glossary={job.glossary} idPrefix={`row-${i}`} />
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="muted" style={{ margin: 0 }}>
              掲載日 <span className="num">{fmtDate(job.published_at)}</span>／最終更新日 <span className="num">{fmtDate(job.content_updated_at)}</span>／掲載終了日{' '}
              <span className="num">{fmtDate(job.expires_at)}</span>
            </p>

            <button type="button" className="btn" onClick={apply}>
              {APPLY_LABEL[job.apply_method]}
            </button>
            <p className="hint" style={{ margin: 0 }}>
              応募は{job.company}へ直接届きます（まちきっぷには届きません）。
            </p>

            <JobQuestions postingId={job.id} company={job.company} questions={questions} idToken={liff.idToken} />

            <div className="report">
              {reportResult && <div className={`notice ${reportResult.ok ? 'ok' : 'danger'}`}>{reportResult.text}</div>}
              {!reportOpen ? (
                <button type="button" className="linkish" onClick={() => setReportOpen(true)}>
                  この求人の内容が違うときは知らせる
                </button>
              ) : (
                <div className="stack report-form">
                  <label htmlFor="report-message">どこが違いましたか</label>
                  <textarea
                    id="report-message"
                    rows={4}
                    maxLength={1000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="例：給与が実際と違った／この求人はもう募集していなかった"
                  />
                  <label htmlFor="report-contact">
                    返事がほしいときの連絡先 <span className="muted">（任意・メールアドレスなど）</span>
                  </label>
                  <input id="report-contact" type="text" maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} />
                  <div aria-hidden style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
                    <label htmlFor="report-website">ウェブサイト</label>
                    <input id="report-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </div>
                  <button type="button" className="btn secondary" onClick={sendReport} disabled={sending || !message.trim()}>
                    {sending ? '送っています…' : '運営に知らせる'}
                  </button>
                  <button type="button" className="linkish" onClick={() => setReportOpen(false)}>
                    やめる
                  </button>
                </div>
              )}
            </div>
          </article>
        )}

        <footer className="footer">
          {noticeNo && <div>特定募集情報等提供事業 届出番号：{noticeNo}</div>}
          <Link href="/settings">求人のお知らせの設定</Link>
          <div>まちきっぷ｜外山企画</div>
        </footer>
      </main>
      <TabBar active="jobs" />
    </>
  );
}
