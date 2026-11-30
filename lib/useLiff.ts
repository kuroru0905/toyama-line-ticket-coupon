'use client';

// LIFF を初期化して、ログイン済みなら IDトークンを返す（ログインは強制しない）
// 求人ページは LINE の外（普通のブラウザ）で開かれても見られるようにするため
import { useEffect, useState } from 'react';
import liff from '@line/liff';

// 求人きっぷのライブID（求人ページで受け取り、詳細ページの記録にも使う）
export const EVENT_KEY = 'machikippu-job-event';

export type LiffState = {
  ready: boolean;
  idToken: string | null;
  inClient: boolean; // LINEアプリの中で開いているか
  canLogin: boolean; // LIFF が使えて、ログインしていない
  login: () => void;
};

export function useLiff(): LiffState {
  const [ready, setReady] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [inClient, setInClient] = useState(false);
  const [canLogin, setCanLogin] = useState(false);

  useEffect(() => {
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
    if (!liffId) {
      setReady(true);
      return;
    }
    liff
      .init({ liffId })
      .then(() => {
        setInClient(liff.isInClient());
        if (liff.isLoggedIn()) setIdToken(liff.getIDToken());
        else setCanLogin(true);
      })
      .catch(() => {
        // LIFF が使えなくても、求人ページは見られる
      })
      .finally(() => setReady(true));
  }, []);

  return {
    ready,
    idToken,
    inClient,
    canLogin,
    login: () => {
      try {
        liff.login({ redirectUri: window.location.href });
      } catch {
        // LIFF が使えない環境では何もしない
      }
    },
  };
}

// 外部のページを開く。LINEの中ならスマホの普段のブラウザで、それ以外は新しいタブで
// mailto: / tel: はそのまま開く
export function openOutside(url: string) {
  if (/^(mailto|tel):/i.test(url)) {
    window.location.href = url;
    return;
  }
  try {
    if (liff.isInClient()) {
      liff.openWindow({ url, external: true });
      return;
    }
  } catch {
    // 下の方法で開く
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

// 記録を送る（画面の動きを止めない。ページを離れても届くよう keepalive）
export function track(body: Record<string, unknown>, idToken: string | null) {
  try {
    fetch('/api/jobs/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 記録できなくても画面はそのまま使える
  }
}
