'use client';

import { MARK_SYMBOL } from '@/lib/prep';
import type { PrepReview } from '@/types/prep';

function Part({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-2">
      <span className="font-mono text-[12px] text-faint">{label}</span>
      <ul className="mt-0.5 list-disc pl-5 text-muted">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/** The coach's review of one answer. */
export default function PrepReviewBox({ review }: { review: PrepReview }) {
  const warmReady = review.verdict === 'ready' && !review.cold;
  return (
    <div className="mt-2 border-l border-line-strong pl-3 text-[14px]">
      <p className="text-ink">
        <span className="mr-2">{MARK_SYMBOL[review.verdict]}</span>
        {review.verdict}
        {warmReady && <span className="ml-2 text-faint">good. prove it cold on another day</span>}
      </p>
      {review.honesty.length > 0 && <Part label="check the facts" items={review.honesty} />}
      {review.keep && (
        <p className="mt-2">
          <span className="mr-2 font-mono text-[12px] text-faint">keep</span>
          <span className="text-muted">{review.keep}</span>
        </p>
      )}
      {!review.directStart && <p className="mt-2 text-muted">Start with the direct answer.</p>}
      {review.recited && <p className="mt-2 text-muted">Sounds read from the keywords. Say it your way.</p>}
      <Part label="hit" items={review.hits} />
      <Part label="missed" items={review.misses} />
      <Part label="fix" items={review.fix} />
      <Part label="better now" items={review.improved} />
      <Part label="still missing" items={review.stillMissing} />
      <Part label="outline" items={review.outline} />
      <Part label="say it clearer" items={review.language} />
      {review.study && (
        <p className="mt-2">
          <span className="mr-2 font-mono text-[12px] text-faint">study</span>
          <span className="text-muted">{review.study}</span>
        </p>
      )}
    </div>
  );
}
