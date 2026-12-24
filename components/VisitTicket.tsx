// 見学きっぷの見た目。一覧と詳細で同じ形を使い、受け取ったかどうかが一目で分かるようにする
// ・blank  受け取る前：白い紙に点線のふち
// ・held   受け取った：青いきっぷ
// ・applied 企業に連絡した：青いきっぷに判子
// ・off    もう使えない：灰色
// 色だけに頼らず、右上の言葉でも状態を伝える
import React from 'react';
import { fmtDay, fmtSlotTime, type Slot, type TicketTone } from '@/lib/visitDisplay';

type Props = {
  tone: TicketTone | 'blank';
  label?: string; // 右上の状態
  labelNote?: string; // 判子に添える日付
  kind?: string;
  title: string;
  company: string;
  slots?: Slot[];
  place?: string;
  allSlots?: boolean; // 日程を全部出す（詳細）
  heading?: 'h1' | 'strong';
  children: React.ReactNode; // 半券（切り取り線の下）
};

export default function VisitTicket({ tone, label, labelNote, kind, title, company, slots = [], place, allSlots, heading: H = 'strong', children }: Props) {
  const shown = allSlots ? slots : slots.slice(0, 1);
  return (
    <div className={`vt ${tone}`}>
      <div className="vt-main">
        <div className="vt-top">
          <span className="vt-kind">{kind ?? '見学きっぷ'}</span>
          {label && (
            <span className="vt-label">
              {tone === 'applied' && (
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                  <path d="M2 7.5 5.5 11 12 3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {label}
              {labelNote && <span className="num">{labelNote}</span>}
            </span>
          )}
        </div>
        <H className="vt-title">{title}</H>
        <span className="vt-company">{company}</span>
        {shown.map((s) => (
          <span key={s.start + s.end} className="vt-slot num">
            <span className="vt-day">{fmtDay(s.start)}</span>
            {fmtSlotTime(s)}
          </span>
        ))}
        {!allSlots && slots.length > 1 && <span className="vt-more">ほか{slots.length - 1}日程</span>}
        {place && <span className="vt-place">{place}</span>}
      </div>
      <div className="vt-stub">{children}</div>
    </div>
  );
}
