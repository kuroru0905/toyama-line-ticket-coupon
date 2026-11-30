'use client';

// 横スクロールを流す仕組み（CSSのアニメーションではなく、スクロール位置を少しずつ動かす）
// ・マウスを乗せても止まらない
// ・指やトラックパッドでつかんで左右に動かせる。マウスはドラッグで動かせる。離して少しすると、また流れ出す
// ・つかんで動かしたときは、指の下のリンクを開かない（タップしたときだけ開く）
// ・キーボードでリンクを選んでいる間は止める（選んだものが逃げないように）
// ・「視差効果を減らす」設定の人には自動では流さない（自分で動かすことはできる）
// 中身は同じ列を2本並べておき、半分まで進んだら先頭に戻すことで、つなぎ目なく回し続ける
import { useEffect, useRef } from 'react';

const RESUME_AFTER_MS = 1500; // 手を離してから、また流れ出すまで
const DRAG_THRESHOLD = 6; // これ以上動いたら「つかんで動かした」とみなす（px）

export function useMarqueeScroll(durationSec: number, deps: unknown[]) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const vp = viewportRef.current;
    const track = trackRef.current;
    if (!vp || !track) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let half = track.scrollWidth / 2;
    let pos = vp.scrollLeft; // 小数のまま持つ（scrollLeft は丸められるので）
    let lastSet = -1; // 自分で動かした位置（ユーザーのスクロールと見分けるため）
    let userUntil = 0; // この時刻までは自動で動かさない
    let keyboardFocus = false;
    let raf = 0;
    let prev = 0;

    // 半分を超えたら戻す（左右どちらにも回り続ける）
    const wrap = (x: number) => {
      if (half <= 0) return x;
      if (x >= half) return x - half;
      if (x < 0) return x + half;
      return x;
    };
    const setScroll = (x: number) => {
      pos = x;
      vp.scrollLeft = x;
      lastSet = vp.scrollLeft;
    };

    const tick = (t: number) => {
      const dt = prev ? Math.min(100, t - prev) : 0;
      prev = t;
      const now = performance.now();
      if (!reduced.matches && !keyboardFocus && now >= userUntil && half > 0) {
        const speed = half / Math.max(1, durationSec); // px / 秒
        setScroll(wrap(pos + (speed * dt) / 1000));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // 指・トラックパッド・ドラッグでのスクロール：位置を合わせ、しばらく自動を止める
    const onScroll = () => {
      const cur = vp.scrollLeft;
      if (Math.abs(cur - lastSet) <= 1) return; // 自分で動かした分
      userUntil = performance.now() + RESUME_AFTER_MS;
      const w = wrap(cur);
      if (w !== cur) setScroll(w);
      else pos = cur;
    };

    // マウスのドラッグで動かす（指は端末のスクロールに任せる）
    let down = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;
    let pointerId = -1;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) {
        if (e.pointerType !== 'mouse') userUntil = performance.now() + RESUME_AFTER_MS * 10; // 指が触れている間は止める
        return;
      }
      down = true;
      moved = false;
      startX = e.clientX;
      startScroll = vp.scrollLeft;
      pointerId = e.pointerId;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < DRAG_THRESHOLD) return;
      if (!moved) {
        moved = true;
        vp.setPointerCapture(pointerId);
        vp.classList.add('is-dragging');
      }
      userUntil = performance.now() + RESUME_AFTER_MS;
      setScroll(wrap(startScroll - dx));
      startScroll = vp.scrollLeft + dx; // 戻したときにずれないよう、基準も合わせる
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') {
        userUntil = performance.now() + RESUME_AFTER_MS;
        return;
      }
      if (!down) return;
      down = false;
      if (vp.hasPointerCapture(pointerId)) vp.releasePointerCapture(pointerId);
      vp.classList.remove('is-dragging');
      userUntil = performance.now() + RESUME_AFTER_MS;
    };
    // ドラッグした直後のクリックは無視する（リンクを開かない）
    const onClickCapture = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      keyboardFocus = !!el && typeof el.matches === 'function' && el.matches(':focus-visible');
    };
    const onFocusOut = () => {
      keyboardFocus = false;
    };
    // 画像の読み込みや画面幅の変化で長さが変わったら測り直す
    const ro = new ResizeObserver(() => {
      half = track.scrollWidth / 2;
      pos = wrap(pos);
    });
    ro.observe(track);

    vp.addEventListener('scroll', onScroll, { passive: true });
    vp.addEventListener('pointerdown', onPointerDown);
    vp.addEventListener('pointermove', onPointerMove);
    vp.addEventListener('pointerup', onPointerUp);
    vp.addEventListener('pointercancel', onPointerUp);
    vp.addEventListener('click', onClickCapture, true);
    vp.addEventListener('focusin', onFocusIn);
    vp.addEventListener('focusout', onFocusOut);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      vp.removeEventListener('scroll', onScroll);
      vp.removeEventListener('pointerdown', onPointerDown);
      vp.removeEventListener('pointermove', onPointerMove);
      vp.removeEventListener('pointerup', onPointerUp);
      vp.removeEventListener('pointercancel', onPointerUp);
      vp.removeEventListener('click', onClickCapture, true);
      vp.removeEventListener('focusin', onFocusIn);
      vp.removeEventListener('focusout', onFocusOut);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationSec, ...deps]);

  return { viewportRef, trackRef };
}
