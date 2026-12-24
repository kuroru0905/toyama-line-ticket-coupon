// 求人ページの上の切り替え：求人／見学・体験
import React from 'react';
import Link from 'next/link';

export default function JobsSwitch({ active }: { active: 'jobs' | 'visits' }) {
  return (
    <nav className="view-mode" aria-label="求人と見学・体験の切り替え">
      <Link href="/jobs" className={active === 'jobs' ? 'on' : ''} aria-current={active === 'jobs' ? 'page' : undefined}>
        求人
      </Link>
      <Link href="/visits" className={active === 'visits' ? 'on' : ''} aria-current={active === 'visits' ? 'page' : undefined}>
        見学・体験
      </Link>
    </nav>
  );
}
