'use client';

import { useState, type ReactNode } from 'react';

export function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-3 font-mono text-[12px] tracking-[0.12em] text-faint">{children}</h2>;
}

/** A row of word buttons; the picked one is ink and medium. Wraps on narrow phones. */
export function WordPick<T extends string>({ label, items, value, onPick }: { label: string; items: readonly { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[13px]">
      {items.map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={value === i.id}
          onClick={() => onPick(i.id)}
          className={value === i.id ? 'font-medium text-ink' : 'text-faint transition-colors hover:text-ink active:text-ink'}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

/** Small copy word. Hidden until hover on pointer screens (unless `always`), always shown faint on touch. */
export function CopyWord({ text, label = 'copy', always = false }: { text: string; label?: string; always?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      // Clipboard can be blocked; the text stays on screen to select by hand.
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={`shrink-0 font-mono text-[12px] text-faint transition-[color,opacity] hover:text-ink active:text-ink ${
        always ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
      }`}
    >
      {done ? 'copied' : label}
    </button>
  );
}

/** Opens noda Talk in a new tab. The link carries text only in its fragment. */
export function NodaLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="shrink-0 font-mono text-[12px] text-faint transition-colors hover:text-ink active:text-ink">
      speak in noda ›
    </a>
  );
}

/** Text meant to copy as is: mono, keeps line breaks, wraps long words. */
export function Block({ label, text, children }: { label: string; text: string; children?: ReactNode }) {
  return (
    <div className="group">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[11px] tracking-[0.12em] text-faint">{label}</span>
        <CopyWord text={text} />
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-[1.7] text-ink">{text}</p>
      {children}
    </div>
  );
}
