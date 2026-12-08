import { createHintStore } from '@/shared/guide/hint-store';

const store = createHintStore('navi');

export const hintCounts = {
  subscribe: store.subscribe,
  get: store.counts,
  getServer: store.serverCounts,
  seen: store.seen,
  bump: store.bump,
  reset: store.reset,
};

export const hintsOnStore = {
  subscribe: store.subscribe,
  get: (): 'on' | 'off' => (store.on() ? 'on' : 'off'),
  getServer: (): 'on' | 'off' => 'on',
  set: (next: 'on' | 'off') => store.setOn(next === 'on'),
};
