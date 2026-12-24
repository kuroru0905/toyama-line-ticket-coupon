'use client';

// 見学きっぷの詳細（LIFF）：内容を読む → きっぷを受け取る → 企業へ直接申し込む
// ・受け取る前は白いきっぷ、受け取ると青いきっぷに変わり、次にすることが1つだけ出る
// ・受け取ったこと・連絡したことはこの端末にだけ残す。名前や連絡先は聞かない
// ・申し込みの連絡は、若者のメール・電話・ブラウザから企業へ直接行く
import React, { useEffect, useRef, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import TabBar from '@/components/TabBar';
import VisitTicket from '@/components/VisitTicket';
import { EVENT_KEY, openOutside, track, useLiff } from '@/lib/useLiff';
import { fmtDay, patchReceived, receivedVisits, receiveVisit, removeVisit, ticketStatus, type ReceivedVisit, type Visit, type VisitState } from '@/lib/visitDisplay';

const STATE_TEXT: Record<string, string> = {
  closed: 'この見学きっぷは受付を終了しました',
  ended: 'この見学きっぷは終了しました',
  cancelled: 'この見学きっぷは中止になりました',
  reviewing: 'この見学きっぷは、企業が内容を直しているところです',
  gone: 'この見学きっぷのページはなくなりました',
};
const APPLY_LABEL: Record<Visit['applyMethod'], string> = {
  email: '企業にメールで申し込む',
  url: '企業の申込ページを開く',
  phone: '企業に電話で申し込む',
};
// 困ったときの窓口（プライバシーポリシーに載せているものと同じ）
const SUPPORT_EMAIL = 'shyuucham0905@gmail.com';

// 申込先を開くリンク。形が正しくないものは開かない。again は申し込んだあとの連絡（日時の相談・キャンセルなど）
function applyHref(v: Visit, again = false): string | null {
  const t = v.applyTarget.trim();
  if (v.applyMethod === 'url') return /^https?:\/\/[^\s]+$/i.test(t) ? t : null;
  if (v.applyMethod === 'email') {
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(t)) return null;
    if (again) return `mailto:${t}?subject=${encodeURIComponent(`見学きっぷ「${v.title}」について`)}`;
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

// 受け取る → 申し込む → 返事を待つ、のどこにいるか
function Steps({ current }: { current: 1 | 2 }) {
  return (
    <ol className="vt-steps">
      {['受け取る', '企業に申し込む', '返事を待つ'].map((t, i) => (
        <li key={t} className={i < current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="vt-step-mark" aria-hidden>
            {i < current ? '✓' : i + 1}
          </span>
          {t}
          {i < current && <span className="sr-only">（ずみ）</span>}
        </li>
      ))}
    </ol>
  );
}

export default function VisitDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const liff = useLiff();
  const router = useRouter();
  const [live, setLive] = useState<Visit | null>(null); // 受付中のときの、いまの内容
  const [state, setState] = useState<VisitState | null>(null);
  const [mine, setMine] = useState<ReceivedVisit | null>(null);
  const [just, setJust] = useState(false); // いま受け取ったところ
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const viewed = useRef(false);
  const ticketRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMine(receivedVisits().find((v) => v.id === params.id) ?? null);
    fetch(`/api/visits/${encodeURIComponent(params.id)}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (r.status === 404) return setState('gone');
        if (!r.ok) throw new Error(j.error || '見学きっぷを読み込めませんでした');
        setState(j.state);
        if (j.state !== 'open') return;
        setLive(j.visit);
        // 受け取ったあとに企業が内容を直していたら、控えも新しくする
        patchReceived(params.id, { title: j.visit.title, company: j.visit.company, visit: j.visit });
      })
      .catch((e) => {
        setState('unknown');
        setError(e instanceof Error && !(e instanceof TypeError) ? e.message : '見学きっぷを読み込めませんでした。電波の良いところで開き直してください');
      });
  }, [params.id]);

  // 詳細を開いた（1回だけ記録）
  useEffect(() => {
    if (!liff.ready || !live || viewed.current) return;
    viewed.current = true;
    track({ type: 'view', visitId: live.id, eventId: eventId() }, liff.idToken);
  }, [liff.ready, liff.idToken, live]);

  const visit = live ?? mine?.visit ?? null;
  const status = mine && state ? ticketStatus(mine, state) : null;

  const receive = () => {
    if (!live) return;
    if (!receiveVisit(live)) setError('この端末にきっぷを保存できませんでした。この画面を閉じる前に申し込んでください。');
    setMine({ id: live.id, title: live.title, company: live.company, visit: live });
    setJust(true);
    // 青く変わったきっぷに、画面と読み上げの位置を移す
    window.setTimeout(() => {
      window.scrollTo(0, 0);
      ticketRef.current?.focus({ preventScroll: true });
    }, 0);
  };

  const patch = (p: Partial<ReceivedVisit>) => {
    if (!mine) return;
    patchReceived(mine.id, p);
    setMine({ ...mine, ...p });
  };

  // again：申し込んだあとの連絡。申込ボタンの数には入れない
  const contact = (again: boolean) => {
    if (!visit) return;
    const href = applyHref(visit, again);
    if (!href) {
      setError('申込先の情報が正しくないため開けませんでした。お手数ですが、下の相談窓口から知らせてください。');
      return;
    }
    if (!again) {
      track({ type: 'apply_click', visitId: visit.id, eventId: eventId() }, liff.idToken);
      patch({ openedAt: new Date().toISOString() });
    }
    openOutside(href);
  };

  const rows: [string, string][] = visit
    ? (
        [
          ['内容', visit.description],
          ['参加費', '無料'],
          ['交通費', visit.transportNote],
          ['持ち物・服装', visit.belongings],
          ['定員の目安', visit.capacityNote],
          ['安全のための条件', visit.safetyNote],
        ] as [string, string][]
      ).filter(([, v]) => v.trim())
    : [];

  const canReceive = !mine && state === 'open' && !!live;

  const stub = () => {
    if (!mine || !status || !visit) return null;
    if (status.tone === 'applied') {
      return (
        <>
          <Steps current={2} />
          <p>
            <strong>{state === 'reviewing' ? '企業が内容を直しています' : '企業からの返事を待ちましょう'}</strong>
            {state === 'reviewing' ? '日時や場所が変わるかもしれません。企業に確かめてください。' : '参加できるかどうかは、企業からの返事で決まります。'}
          </p>
          <button type="button" className="btn secondary" onClick={() => contact(true)}>
            企業にもう一度連絡する
          </button>
          <p className="vt-target">連絡先：{visit.applyTarget}</p>
          <button type="button" className="linkish" onClick={() => patch({ appliedAt: undefined, openedAt: undefined })}>
            「連絡した」を取り消す
          </button>
        </>
      );
    }
    if (state !== 'open') {
      return (
        <>
          <p style={{ margin: 0 }}>{status.next}。</p>
          {mine.appliedAt && state === 'cancelled' && (
            <button type="button" className="btn secondary" style={{ marginTop: 12 }} onClick={() => contact(true)}>
              企業に連絡する
            </button>
          )}
        </>
      );
    }
    if (mine.openedAt) {
      return (
        <>
          <Steps current={1} />
          <p>
            <strong>企業への連絡は終わりましたか？</strong>
            まちきっぷには分からないので、終わったら押してください。
          </p>
          <button type="button" className="btn" onClick={() => patch({ appliedAt: new Date().toISOString() })}>
            連絡した
          </button>
          <button type="button" className="btn secondary" style={{ marginTop: 10 }} onClick={() => contact(false)}>
            まだなので、もう一度開く
          </button>
          <p className="vt-target">申込先：{visit.applyTarget}</p>
        </>
      );
    }
    return (
      <>
        <Steps current={1} />
        <p>
          <strong>{just ? 'きっぷを受け取りました' : '申し込みはまだ終わっていません'}</strong>
          {fmtDay(visit.applyDeadline)}までに、希望の日時を企業へ直接伝えてください。
        </p>
        <button type="button" className="btn" onClick={() => contact(false)}>
          {APPLY_LABEL[visit.applyMethod]}
        </button>
        <p className="vt-target">申込先：{visit.applyTarget}</p>
      </>
    );
  };

  return (
    <>
      <main className={`app jobs ${canReceive ? 'has-action' : ''}`}>
        <div className="back-row">
          <Link href="/visits">‹ 見学・体験の一覧へ</Link>
        </div>

        <div className="stack">
          {error && <div className="notice danger">{error}</div>}
          {!state && <p className="empty">読み込んでいます…</p>}

          {state && state !== 'open' && state !== 'unknown' && (
            <div className={`notice ${state === 'closed' && mine?.appliedAt ? '' : 'warn'}`}>
              <strong>{STATE_TEXT[state]}</strong>
              {!mine
                ? 'ほかの見学・体験は一覧から見られます。'
                : mine.appliedAt
                  ? state === 'closed'
                    ? '申し込んだ方は、企業の案内にしたがってください。'
                    : 'くわしいことは、企業へ直接確かめてください。'
                  : visit
                    ? '下は、受け取ったときの内容です。'
                    : ''}
            </div>
          )}

          {/* 前の版で受け取ったきっぷには控えがない */}
          {state && mine && status && !visit && (
            <VisitTicket tone={status.tone} label={status.label} title={mine.title} company={mine.company} heading="h1">
              <p style={{ margin: 0 }}>{status.next}。</p>
            </VisitTicket>
          )}

          {state && visit && (
            <article className="stack job-detail">
              {mine && status ? (
                <section className={`vt-focus ${just ? 'arrive' : ''}`} aria-label="受け取った見学きっぷ" ref={ticketRef} tabIndex={-1}>
                  <VisitTicket
                    tone={status.tone}
                    label={status.label}
                    labelNote={status.tone === 'applied' && mine.appliedAt ? fmtDay(mine.appliedAt) : undefined}
                    kind={visit.kind}
                    title={visit.title}
                    company={visit.company}
                    slots={visit.slots}
                    place={visit.place}
                    allSlots
                    heading="h1"
                  >
                    {stub()}
                  </VisitTicket>
                </section>
              ) : (
                <VisitTicket tone="blank" kind={visit.kind} title={visit.title} company={visit.company} slots={visit.slots} place={visit.place} allSlots heading="h1">
                  <p style={{ margin: 0 }}>申込は{fmtDay(visit.applyDeadline)}まで</p>
                </VisitTicket>
              )}

              <dl className="job-dl">
                {rows.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>

              {state === 'open' && !mine?.appliedAt && (
                <section className="easy-summary" aria-labelledby="visit-notes">
                  <h2 id="visit-notes">申し込む前に</h2>
                  <ul>
                    <li>採用の選考ではありません。履歴書はいりません。</li>
                    <li>18歳未満の方は、保護者の同意を得てから申し込んでください。</li>
                    <li>学校の許可がいるかどうかは、自分の学校に確かめてください。</li>
                    <li>申し込みは{visit.company}へ直接届きます。まちきっぷには届きません。</li>
                  </ul>
                </section>
              )}

              <p className="hint" style={{ margin: 0 }}>
                内容が違う・困ったことがあったときは、まちきっぷ運営へ：
                <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`見学きっぷ「${visit.title}」について`)}`}>{SUPPORT_EMAIL}</a>
              </p>
            </article>
          )}

          {state && mine && (
            <div className="vt-remove">
              {!removing ? (
                <button type="button" className="linkish" onClick={() => setRemoving(true)}>
                  このきっぷを自分のきっぷから消す
                </button>
              ) : (
                <div className="notice warn" role="group" aria-label="きっぷを消す確認">
                  <strong>この端末からきっぷを消しますか？</strong>
                  {mine.appliedAt ? '消しても、企業への申し込みは取り消されません。やめるときは企業へ直接連絡してください。' : '受付中なら、一覧からもう一度受け取れます。'}
                  <div className="vt-remove-actions">
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        removeVisit(mine.id);
                        router.push('/visits');
                      }}
                    >
                      消す
                    </button>
                    <button type="button" className="btn" onClick={() => setRemoving(false)}>
                      残しておく
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {state && !mine && state !== 'open' && (
            <Link href="/visits" className="btn secondary">
              見学・体験の一覧を見る
            </Link>
          )}
        </div>

        <footer className="footer">
          <div>まちきっぷ｜外山企画</div>
        </footer>
      </main>
      {canReceive && (
        <div className="action-bar">
          <button type="button" className="btn" onClick={receive}>
            見学きっぷを受け取る
          </button>
        </div>
      )}
      <TabBar active="jobs" />
    </>
  );
}
