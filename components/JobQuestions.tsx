'use client';

// ききたいこと（匿名Q&A）：求人の詳細ページに出す
// ・公開済みの質問と回答を並べる（運営が確かめたものだけ）
// ・質問は匿名で送る。名前や連絡先は聞かない。届いた質問は運営が確かめてから企業に渡し、回答と一緒に公開する
import React, { useState } from 'react';

export type PublishedQuestion = { id: string; question: string; answer: string; publishedAt: string | null };

const MIN = 5;
const MAX = 300;

export default function JobQuestions({
  postingId,
  company,
  questions,
  idToken,
}: {
  postingId: string;
  company: string;
  questions: PublishedQuestion[];
  idToken: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [website, setWebsite] = useState(''); // ボット避け（画面には出さない）
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const len = text.trim().length;

  const send = async () => {
    if (len < MIN || len > MAX) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch(`/api/jobs/${postingId}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
        body: JSON.stringify({ question: text, website }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || '送れませんでした');
      setResult({ ok: true, text: '質問を受け付けました。運営が確かめてから企業に届け、回答が付いたらこのページに載ります（数日かかることがあります）。' });
      setText('');
      setOpen(false);
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : '送れませんでした' });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="qa" aria-labelledby="qa-title">
      <h2 id="qa-title" className="job-original-title">
        ききたいこと
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        この求人について、匿名で{company}に質問できます。回答はこのページに載り、だれでも読めます。
      </p>

      {questions.length === 0 ? (
        <p className="empty" style={{ margin: 0 }}>
          まだ質問はありません。
        </p>
      ) : (
        <ul className="qa-list">
          {questions.map((q) => (
            <li key={q.id} className="qa-item">
              <div className="qa-q">
                <span className="qa-mark q" aria-label="質問">
                  Q
                </span>
                <p>{q.question}</p>
              </div>
              <div className="qa-a">
                <span className="qa-mark a" aria-label={`${company}の回答`}>
                  A
                </span>
                <p>{q.answer}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {result && (
        <div className={`notice ${result.ok ? 'ok' : 'danger'}`} role="status">
          {result.text}
        </div>
      )}

      {!open ? (
        <button type="button" className="btn secondary" onClick={() => setOpen(true)}>
          匿名で質問する
        </button>
      ) : (
        <div className="stack qa-form">
          <label htmlFor="qa-text">ききたいこと</label>
          <textarea
            id="qa-text"
            rows={4}
            maxLength={MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="例：残業は月にどれくらいありますか？／車がなくても通えますか？"
          />
          <p className="hint" style={{ margin: 0, textAlign: 'left' }}>
            {len}／{MAX}文字。名前・学校名・連絡先など、あなたが分かることは書かないでください。応募や面接の申し込みは、上の「応募する」から企業へ直接どうぞ。
          </p>
          <div aria-hidden style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
            <label htmlFor="qa-website">ウェブサイト</label>
            <input id="qa-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          <button type="button" className="btn" onClick={send} disabled={sending || len < MIN || len > MAX}>
            {sending ? '送っています…' : '匿名で送る'}
          </button>
          <button type="button" className="linkish" onClick={() => setOpen(false)}>
            やめる
          </button>
        </div>
      )}
    </section>
  );
}
