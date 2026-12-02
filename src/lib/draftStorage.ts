// UID-scoped localStorage and sessionStorage drafts for navi.
// TTL default: 7 days for local drafts. No em dashes anywhere.

import { useCallback, useEffect, useRef, useState } from 'react';

const DRAFT_PREFIX = 'navi.draft';
const DEFAULT_TTL_MS = 7 * 86_400_000;

export type StoredDraft<T> = {
  data: T;
  savedAt: number;
  v: 1;
};

export function naviDraftKey(uid: string | null | undefined, name: string): string {
  const safeUid = uid && uid.trim() ? uid.trim() : 'anon';
  return `${DRAFT_PREFIX}.${safeUid}.${name}`;
}

export function readLocalDraft<T>(key: string, maxAgeMs = DEFAULT_TTL_MS): StoredDraft<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>> | null;
    if (!parsed || typeof parsed.savedAt !== 'number' || !('data' in parsed)) return null;
    if (Date.now() - parsed.savedAt > maxAgeMs) {
      window.localStorage.removeItem(key);
      return null;
    }
    return { data: parsed.data as T, savedAt: parsed.savedAt, v: 1 };
  } catch {
    return null;
  }
}

export function writeLocalDraft<T>(key: string, data: T): number | null {
  if (typeof window === 'undefined') return null;
  const savedAt = Date.now();
  try {
    const payload: StoredDraft<T> = { data, savedAt, v: 1 };
    window.localStorage.setItem(key, JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

export function clearLocalDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function readSessionState<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeSessionState<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function clearSessionState(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function useLocalDraft<T>(
  key: string | null,
  value: T,
  options: {
    hasContent?: (v: T) => boolean;
    onRestore?: (draft: T, savedAt: number) => void;
    delayMs?: number;
  } = {},
) {
  const { hasContent, onRestore, delayMs = 250 } = options;
  const latestRef = useRef(value);
  const restoredKeyRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasContentRef = useRef(hasContent);
  const onRestoreRef = useRef(onRestore);

  useEffect(() => {
    latestRef.current = value;
  });

  useEffect(() => {
    hasContentRef.current = hasContent;
    onRestoreRef.current = onRestore;
  }, [hasContent, onRestore]);

  // Restore once per key change.
  useEffect(() => {
    if (!key) return;
    if (restoredKeyRef.current === key) return;
    restoredKeyRef.current = key;
    const saved = readLocalDraft<T>(key);
    if (saved && onRestoreRef.current) {
      onRestoreRef.current(saved.data, saved.savedAt);
    }
  }, [key]);

  const flush = useCallback(() => {
    if (!key) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const cur = latestRef.current;
    if (hasContentRef.current && !hasContentRef.current(cur)) {
      clearLocalDraft(key);
      return;
    }
    writeLocalDraft(key, cur);
  }, [key]);

  // Debounced persist whenever value changes.
  useEffect(() => {
    if (!key) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flush();
    }, delayMs);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [key, value, delayMs, flush]);

  // H1: Synchronous localStorage flush on pagehide and unmount.
  useEffect(() => {
    if (!key) return;
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      flush();
    };
  }, [key, flush]);

  const clear = useCallback(() => {
    if (!key) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    clearLocalDraft(key);
  }, [key]);

  return { flush, clear };
}

export function useDraftText(key: string | null, initial = '') {
  const [text, setText] = useState(initial);
  const { clear, flush } = useLocalDraft(key, text, {
    hasContent: (v) => v.trim().length > 0,
    onRestore: (saved) => {
      if (typeof saved === 'string' && saved.length > 0) setText(saved);
    },
  });
  return { text, setText, clear, flush };
}

/**
 * useState that survives reload and leaving the page. Reads at first render (views
 * mount after sign-in, so there is no server markup to mismatch). `empty` values clear the key.
 * `session` keeps it for this tab only.
 */
export function usePersistentState<T>(
  key: string | null,
  initial: T,
  opts: { empty?: (v: T) => boolean; session?: boolean } = {},
): [T, (next: T | ((prev: T) => T)) => void, () => void] {
  const { empty, session = false } = opts;
  const read = (k: string | null): T => {
    if (!k) return initial;
    if (session) return readSessionState<T>(k) ?? initial;
    return readLocalDraft<T>(k)?.data ?? initial;
  };
  const [value, setValue] = useState<T>(() => read(key));
  // A key that arrives later (data still loading) or changes reads its own saved value.
  const [loadedKey, setLoadedKey] = useState(key);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setValue(read(key));
  }
  const latest = useRef(value);
  const keyRef = useRef(key);
  const emptyRef = useRef(empty);

  useEffect(() => {
    latest.current = value;
    keyRef.current = key;
    emptyRef.current = empty;
  });

  const write = useCallback(() => {
    const k = keyRef.current;
    if (!k) return;
    const v = latest.current;
    const isEmpty = emptyRef.current ? emptyRef.current(v) : false;
    if (session) {
      if (isEmpty) clearSessionState(k);
      else writeSessionState(k, v);
    } else if (isEmpty) clearLocalDraft(k);
    else writeLocalDraft(k, v);
  }, [session]);

  useEffect(() => {
    if (!key) return;
    const t = setTimeout(write, 250);
    return () => clearTimeout(t);
  }, [key, value, write]);

  useEffect(() => {
    if (!key) return;
    window.addEventListener('pagehide', write);
    return () => {
      window.removeEventListener('pagehide', write);
      write();
    };
  }, [key, write]);

  const clear = useCallback(() => {
    const k = keyRef.current;
    latest.current = initial;
    setValue(initial);
    if (!k) return;
    if (session) clearSessionState(k);
    else clearLocalDraft(k);
    // initial is a stable literal at call sites
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  return [value, setValue, clear];
}
