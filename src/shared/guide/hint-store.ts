// Generated from _shared/modules/guide/hint-store.ts. Edit there, then run: ws kit sync
// Hint view counts and the on/off switch, per device in localStorage.
// Safari private mode throws on storage, so every access is guarded.

import { bumpHint, parseHintCounts, type HintCounts } from './hint';

const EMPTY: HintCounts = {};

export interface HintStore {
  subscribe(fn: () => void): () => void;
  counts(): HintCounts;
  serverCounts(): HintCounts;
  on(): boolean;
  serverOn(): boolean;
  seen(id: string): boolean;
  bump(id: string): void;
  setOn(value: boolean): void;
  reset(): void;
}

export function createHintStore(appPrefix: string): HintStore {
  const countsKey = `${appPrefix}.hints`;
  const onKey = `${appPrefix}.hints.on`;

  const listeners = new Set<() => void>();
  let counts: HintCounts | null = null;
  let on: boolean | null = null;
  const notify = () => listeners.forEach((fn) => fn());

  function readCounts(): HintCounts {
    if (counts) return counts;
    try {
      counts = parseHintCounts(localStorage.getItem(countsKey));
    } catch {
      counts = EMPTY;
    }
    return counts;
  }

  function readOn(): boolean {
    if (on !== null) return on;
    try {
      on = localStorage.getItem(onKey) !== 'off';
    } catch {
      on = true;
    }
    return on;
  }

  function save(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode: lives for this visit only.
    }
  }

  // Each hint counts once per page load, however often it renders.
  const seenThisLoad = new Set<string>();

  function setOn(value: boolean) {
    on = value;
    save(onKey, value ? 'on' : 'off');
    notify();
  }

  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    counts: readCounts,
    serverCounts: () => EMPTY,
    on: readOn,
    serverOn: () => false,
    seen: (id: string) => seenThisLoad.has(id),
    bump(id: string) {
      if (seenThisLoad.has(id)) return;
      seenThisLoad.add(id);
      const next = bumpHint(readCounts(), id);
      if (next === readCounts()) return;
      counts = next;
      save(countsKey, JSON.stringify(next));
      notify();
    },
    setOn,
    reset() {
      seenThisLoad.clear();
      counts = EMPTY;
      save(countsKey, '{}');
      setOn(true);
    },
  };
}
