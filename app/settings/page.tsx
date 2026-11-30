'use client';

// 設定（LIFF）：「求人のお知らせを受け取らない」の切り替え。止めた日時はサーバーで記録する
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLiff } from '@/lib/useLiff';

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export default function SettingsPage() {
  const liff = useLiff();
  const [optOut, setOptOut] = useState<boolean | null>(null);
  const [optOutAt, setOptOutAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!liff.idToken) return;
    try {
      const res = await fetch('/api/settings', { headers: { Authorization: `Bearer ${liff.idToken}` }, cache: 'no-store' });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || '設定を読み込めませんでした');
      setOptOut(Boolean(j.jobInfoOptOut));
      setOptOutAt(j.optOutAt ?? null);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '設定を読み込めませんでした' });
    }
  }, [liff.idToken]);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (next: boolean) => {
    if (!liff.idToken) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${liff.idToken}` },
        body: JSON.stringify({ jobInfoOptOut: next }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || '保存できませんでした');
      setOptOut(Boolean(j.jobInfoOptOut));
      setOptOutAt(j.optOutAt ?? null);
      setMsg({ ok: true, text: next ? '求人のお知らせを止めました。これからは届きません。' : '求人のお知らせを受け取るようにしました。' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '保存できませんでした' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="app">
      <div className="back-row">
        <Link href="/">‹ チケット・クーポンへ</Link>
      </div>
      <header className="topbar">
        <h1>設定</h1>
      </header>
      <div className="stack">
        {!liff.ready && <p className="empty">読み込んでいます…</p>}
        {liff.ready && !liff.idToken && (
          <div className="stack">
            <div className="notice">設定を変えるには、LINEでログインしてください。</div>
            {liff.canLogin && (
              <button type="button" className="btn" style={{ background: '#06c755', borderColor: '#06c755' }} onClick={liff.login}>
                LINEでログインする
              </button>
            )}
          </div>
        )}

        {liff.idToken && (
          <section className="setting-card" aria-labelledby="job-info-title">
            <h2 id="job-info-title">求人のお知らせ</h2>
            <p className="muted">
              求人配信ありのライブでは、入場した方にだけ、公式LINEで地元企業の求人ページをお知らせします（1つのライブにつき1回）。
            </p>
            {optOut === null ? (
              <p className="empty">読み込んでいます…</p>
            ) : (
              <label className="switch-row">
                <input type="checkbox" role="switch" checked={!optOut} disabled={saving} onChange={(e) => change(!e.target.checked)} />
                <span>{optOut ? '受け取らない' : '受け取る'}</span>
              </label>
            )}
            {optOut && optOutAt && <p className="muted">{fmt(optOutAt)} に止めました。</p>}
          </section>
        )}

        {msg && <div className={`notice ${msg.ok ? 'ok' : 'danger'}`} role="status">{msg.text}</div>}

        <Link href="/jobs" className="btn secondary">
          求人ページを見る
        </Link>
      </div>
    </main>
  );
}
