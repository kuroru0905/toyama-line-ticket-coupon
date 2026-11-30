'use client';

// 画面上部の横スクロール：まちきっぷ パートナーズのロゴまたは名前を流す（企業・店舗枠と管理者が足した掲示）
// ・ロゴは本来の色のまま。触れても止まらず、指でつかんで動かせる（離すとまた流れる）
// ・ホームページが登録されていれば、押すとスマホの普段のブラウザ（Safari・Chrome など）で開く
import React, { useEffect, useState } from 'react';
import { trimLogo } from '@/lib/trimLogo';
import { useMarqueeScroll } from '@/lib/useMarqueeScroll';

type Partner = { id: string; name: string; logoUrl: string | null; websiteUrl: string | null; tier: 'corporate' | 'store' | 'extra' };

// LINEの中なら外のブラウザで、それ以外（PCのブラウザなど）なら新しいタブで開く
async function openExternal(url: string) {
  try {
    const { default: liff } = await import('@line/liff');
    if (liff.isInClient()) {
      liff.openWindow({ url, external: true });
      return;
    }
  } catch {
    // LIFF が使えないときは下の方法で開く
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function PartnerMarquee() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [trimmed, setTrimmed] = useState<Record<string, string>>({}); // 余白を切り落としたロゴ
  const [broken, setBroken] = useState<Record<string, true>>({}); // 読み込めなかったロゴ（名前で出す）

  useEffect(() => {
    let alive = true;
    fetch('/api/partners')
      .then((r) => (r.ok ? r.json() : { partners: [] }))
      .then((j: { partners?: Partner[] }) => alive && setPartners(j.partners ?? []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // ロゴの透明な余白を切り落としてから出す（項目どうしの間隔をそろえるため）
  useEffect(() => {
    let alive = true;
    partners.forEach((p) => {
      if (!p.logoUrl) return;
      const src = p.logoUrl;
      trimLogo(src).then((t) => alive && setTrimmed((m) => (m[src] === t ? m : { ...m, [src]: t })));
    });
    return () => {
      alive = false;
    };
  }, [partners]);

  // 画面幅より長くなるよう、少ないときは繰り返す（つなぎ目なく流すため同じ列を2本並べる）
  const hidden = partners.length === 0;
  const times = Math.max(1, Math.ceil(8 / Math.max(1, partners.length)));
  const row: Partner[] = Array.from({ length: times }, () => partners).flat();
  const duration = Math.max(24, row.length * 4);
  const { viewportRef, trackRef } = useMarqueeScroll(duration, [hidden, row.length]);

  if (hidden) return null;

  return (
    <aside className="marquee" aria-label="まちきっぷ パートナーズ">
      <div ref={viewportRef} className="marquee-viewport">
        <ul ref={trackRef} className="marquee-track">
          {[...row, ...row].map((p, i) => {
            const copy = i >= partners.length; // 2周目以降は読み上げ・キーボード操作の対象にしない
            const body =
              p.logoUrl && !broken[p.logoUrl] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={trimmed[p.logoUrl] ?? p.logoUrl}
                  alt={p.name}
                  className="marquee-logo"
                  decoding="async"
                  draggable={false}
                  onError={() => setBroken((b) => ({ ...b, [p.logoUrl as string]: true }))}
                />
              ) : (
                <span className="marquee-name">{p.name}</span>
              );
            const url = p.websiteUrl;
            return (
              <li key={`${p.id}-${i}`} className="marquee-item" aria-hidden={copy ? true : undefined}>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="marquee-link"
                    tabIndex={copy ? -1 : undefined}
                    title={`${p.name}のホームページ（ブラウザで開きます）`}
                    draggable={false}
                    onClick={(e) => {
                      if (e.defaultPrevented) return; // つかんで動かした直後は開かない
                      e.preventDefault();
                      openExternal(url);
                    }}
                  >
                    {body}
                  </a>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
