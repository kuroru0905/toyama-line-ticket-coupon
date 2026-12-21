'use client';

// 求人の詳細の読み方（explain：AI解説モード／plain：解説なしモード）を覚えておく
// ・LINEでログインしているときは、ユーザーごとにサーバーへ保存する（別の端末でも同じになる）
// ・LINEの外では、この端末（localStorage）に保存する
// ・初めは AI解説モード
import { useCallback, useEffect, useState } from 'react';

export type JobViewMode = 'explain' | 'plain';
const KEY = 'machikippu-job-view-mode';
const isMode = (v: unknown): v is JobViewMode => v === 'explain' || v === 'plain';

function readLocal(): JobViewMode | null {
  try {
    const v = localStorage.getItem(KEY);
    return isMode(v) ? v : null;
  } catch {
    return null;
  }
}

function writeLocal(m: JobViewMode) {
  try {
    localStorage.setItem(KEY, m);
  } catch {
    // 保存できなくても、この画面の中では切り替わる
  }
}

export function useJobViewMode(ready: boolean, idToken: string | null) {
  const [mode, setModeState] = useState<JobViewMode>('explain');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const local = readLocal();
    if (local) setModeState(local);
  }, []);

  // ログインしていれば、サーバーに保存した値を使う
  useEffect(() => {
    if (!ready || !idToken) return;
    let cancelled = false;
    fetch('/api/settings', { headers: { Authorization: `Bearer ${idToken}` }, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j || !isMode(j.jobViewMode)) return;
        setModeState(j.jobViewMode);
        writeLocal(j.jobViewMode);
      })
      .catch(() => {
        // 読めなくても、端末に保存した値で表示する
      });
    return () => {
      cancelled = true;
    };
  }, [ready, idToken]);

  const setMode = useCallback(
    async (next: JobViewMode) => {
      const prev = mode;
      setModeState(next);
      writeLocal(next);
      setError(null);
      if (!idToken) return;
      setSaving(true);
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ jobViewMode: next }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || '保存できませんでした');
      } catch (e) {
        setModeState(prev);
        writeLocal(prev);
        setError(e instanceof Error ? e.message : '保存できませんでした');
      } finally {
        setSaving(false);
      }
    },
    [idToken, mode],
  );

  return { mode, setMode, saving, error };
}
