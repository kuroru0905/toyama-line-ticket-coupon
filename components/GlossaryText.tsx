'use client';

// 原文の中の難しい言葉に下線を付け、タップすると解説を出す（AI解説モード）
// ・原文の文字は書き換えない。下線を付けて、押せるようにするだけ
// ・長い言葉から先に探す（「固定残業代」と「残業」が両方あるとき、長い方を優先）
import React, { useMemo, useState } from 'react';

export type GlossaryItem = { term: string; explanation: string };

type Piece = { text: string; item?: GlossaryItem };

function split(text: string, glossary: GlossaryItem[]): Piece[] {
  const items = [...glossary].sort((a, b) => b.term.length - a.term.length);
  const out: Piece[] = [];
  let buf = '';
  let i = 0;
  while (i < text.length) {
    const hit = items.find((g) => text.startsWith(g.term, i));
    if (hit) {
      if (buf) out.push({ text: buf });
      buf = '';
      out.push({ text: hit.term, item: hit });
      i += hit.term.length;
    } else {
      buf += text[i];
      i += 1;
    }
  }
  if (buf) out.push({ text: buf });
  return out;
}

export default function GlossaryText({ text, glossary, idPrefix }: { text: string; glossary: GlossaryItem[]; idPrefix: string }) {
  const pieces = useMemo(() => split(text, glossary), [text, glossary]);
  const [open, setOpen] = useState<string | null>(null);
  const active = open ? glossary.find((g) => g.term === open) : undefined;
  const boxId = `${idPrefix}-explain`;

  return (
    <>
      {pieces.map((p, i) =>
        p.item ? (
          <button
            key={i}
            type="button"
            className={`term ${open === p.item.term ? 'open' : ''}`}
            aria-expanded={open === p.item.term}
            aria-controls={boxId}
            onClick={() => setOpen(open === p.item!.term ? null : p.item!.term)}
          >
            {p.text}
          </button>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
      {active && (
        <span id={boxId} className="term-explain" role="note">
          <strong>{active.term}</strong>
          {active.explanation}
          <span className="term-explain-note">AIによる解説です。くわしくは企業に確かめてください。</span>
        </span>
      )}
    </>
  );
}
