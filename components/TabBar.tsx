'use client';

// 画面下のタブ：イベント／お店／しごと（3つのきっぷを同じ大きさで並べる。名前は仮）
// イベント（チケット）・お店（クーポン）はトップ画面の中で切り替え（onSelect）、しごとは /jobs ページへ移る
import React from 'react';
import Link from 'next/link';

export type MainTab = 'tickets' | 'coupons' | 'jobs';

type Props = {
  active: MainTab;
  // トップ画面ではタブの切り替えをその場で行う。ほかの画面では渡さない（ページを移る）
  onSelect?: (t: 'tickets' | 'coupons') => void;
  couponDot?: boolean; // 使えるクーポンがあるとき
};

function TicketIcon() {
  return (
    <svg className="tab-icon" width="26" height="22" viewBox="0 0 26 22" aria-hidden>
      <path d="M2 5a2 2 0 0 1 2-2h18a2 2 0 0 1 2 2v3a3 3 0 0 0 0 6v3a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-3a3 3 0 0 0 0-6Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M17 4v14" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 2.4" />
    </svg>
  );
}
function CouponIcon() {
  return (
    <svg className="tab-icon" width="24" height="22" viewBox="0 0 24 22" aria-hidden>
      <rect x="2.5" y="8" width="19" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M1.5 5h21v3h-21zM12 5v15M12 5c-1-3-6-4-6-1s5 1 6 1Zm0 0c1-3 6-4 6-1s-5 1-6 1Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
function JobIcon() {
  return (
    <svg className="tab-icon" width="24" height="22" viewBox="0 0 24 22" aria-hidden>
      <rect x="2.5" y="6.5" width="19" height="13" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 6.5V4.8A1.8 1.8 0 0 1 10.3 3h3.4a1.8 1.8 0 0 1 1.8 1.8v1.7M2.5 12h19M11 12v2h2v-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export default function TabBar({ active, onSelect, couponDot }: Props) {
  const item = (t: MainTab, label: string, icon: React.ReactNode, href: string, dot?: boolean) => {
    const selected = active === t;
    const content = (
      <>
        {icon}
        {label}
        {dot && <span className="dot" aria-label="使えるクーポンがあります" />}
      </>
    );
    // トップ画面の中での切り替え
    if (onSelect && t !== 'jobs') {
      return (
        <button key={t} type="button" role="tab" className="tab" aria-selected={selected} onClick={() => onSelect(t)}>
          {content}
        </button>
      );
    }
    return (
      <Link key={t} href={href} role="tab" className="tab" aria-selected={selected} aria-current={selected ? 'page' : undefined}>
        {content}
      </Link>
    );
  };

  return (
    <nav className="tabbar" aria-label="画面の切り替え">
      <div className="tabbar-inner" role="tablist">
        {item('tickets', 'イベント', <TicketIcon />, '/')}
        {item('coupons', 'お店', <CouponIcon />, '/?tab=coupons', couponDot)}
        {item('jobs', 'しごと', <JobIcon />, '/jobs')}
      </div>
    </nav>
  );
}
