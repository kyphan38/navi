// ---------------------------------------------------------------------------
// navi - Check firestore.rules against the running emulator
//
//   npm run emu          # terminal 1 (writes rules for dev@navi.test)
//   npm run test:rules   # terminal 2
//
// Signs in as the allowed user and as a stranger, then tries reads and
// writes that must pass or fail. Exits 1 on the first surprise.
// ---------------------------------------------------------------------------

import { deleteApp, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from 'firebase/auth';
import { addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, increment, setDoc, setLogLevel, updateDoc } from 'firebase/firestore';

// Denied writes are expected here; the SDK would log each one as an error.
setLogLevel('silent');

import { existsSync, readFileSync } from 'node:fs';

// Same email as `npm run rules -- --emu`: .env.local, else the dev email.
function allowedEmail() {
  if (existsSync('.env.local')) {
    const m = readFileSync('.env.local', 'utf8').match(/^\s*ALLOWED_USER_EMAIL\s*=\s*['"]?([^'"\s]+)/m);
    if (m) return m[1].toLowerCase();
  }
  return 'dev@navi.test';
}

const apps = [];

async function client(name, email) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-navi', appId: 'demo-app' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9110', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8110);
  // One emulator account per email: an old account keeps its old email.
  const token = JSON.stringify({ sub: `check-${name}-${email}`, email, email_verified: true });
  const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
  return { db, uid: cred.user.uid };
}

const profile = { role: 'DevOps engineer', years: 2, context: 'payment app', focus: 'security', hoursPerWeek: 5 };

let failed = 0;
async function expect(label, shouldPass, fn) {
  let ok;
  try {
    await fn();
    ok = true;
  } catch (err) {
    if (err?.code !== 'permission-denied') throw err;
    ok = false;
  }
  const good = ok === shouldPass;
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${label} (${ok ? 'allowed' : 'denied'})`);
}

const me = await client('me', allowedEmail());
const stranger = await client('stranger', 'someone@example.com');
const mine = (...p) => doc(me.db, 'users', me.uid, ...p);

// The emulator account can be the same one the app uses: keep its profile and
// write test days far in the past, so a check never changes real test data.
const savedProfile = await getDoc(mine('meta', 'profile'));

await expect('owner writes a valid profile', true, () => setDoc(mine('meta', 'profile'), profile));
await expect('owner reads the profile', true, () => getDoc(mine('meta', 'profile')));
await expect('owner writes years = 99', false, () => setDoc(mine('meta', 'profile'), { ...profile, years: 99 }));
await expect('owner writes an unknown key', false, () => setDoc(mine('meta', 'profile'), { ...profile, extra: 1 }));
await expect('owner reads a drill key', false, () => getDoc(mine('drillKeys', 'x')));
await expect('owner creates a drill', false, () => addDoc(collection(me.db, 'users', me.uid, 'drills'), { group: 'tech' }));
await expect('owner writes another uid', false, () => setDoc(doc(me.db, 'users', stranger.uid, 'meta', 'profile'), profile));
await expect('stranger writes own profile', false, () =>
  setDoc(doc(stranger.db, 'users', stranger.uid, 'meta', 'profile'), profile),
);
await expect('stranger reads owner profile', false, () => getDoc(doc(stranger.db, 'users', me.uid, 'meta', 'profile')));
await expect('owner writes a bad day id', false, () =>
  setDoc(mine('days', 'today'), { moduleIds: [], drillId: null, minutes: 0, note: '', confidence: null, updatedAt: 1 }),
);
await expect('owner writes a valid day', true, () =>
  setDoc(mine('days', '2000-01-01'), { moduleIds: [], drillId: null, minutes: 30, note: '', confidence: 3, updatedAt: 1 }),
);

await expect('owner writes a day with reviews', true, () =>
  setDoc(mine('days', '2000-01-02'), { moduleIds: [], drillId: null, minutes: 0, note: '', confidence: null, reviews: 3, updatedAt: 1 }),
);
await expect('owner writes negative reviews', false, () =>
  setDoc(mine('days', '2000-01-02'), { moduleIds: [], drillId: null, minutes: 0, note: '', confidence: null, reviews: -1, updatedAt: 1 }),
);
// Same writes as bumpDayReviews: a new day with defaults, then only the counter.
await deleteDoc(mine('days', '2000-01-03')).catch(() => {});
await expect('owner counts a review on a new day', true, () =>
  setDoc(
    mine('days', '2000-01-03'),
    { moduleIds: [], drillId: null, minutes: 0, note: '', confidence: null, reviews: increment(1), updatedAt: 1 },
    { merge: true },
  ),
);
await expect('owner counts a review on an existing day', true, () => updateDoc(mine('days', '2000-01-03'), { reviews: increment(1), updatedAt: 2 }));

const basic = { deck: 'linux', status: 'learning', readAt: 1, box: 2, nextReviewAt: 5, lastKind: 'predict', blindSpots: 0, stuck: 1, stuckAt: [3], updatedAt: 1 };
await expect('owner writes a valid basics state', true, () => setDoc(mine('basics', 'rules-check'), basic));
await expect('owner writes a basics state with box 9', false, () => setDoc(mine('basics', 'rules-check'), { ...basic, box: 9 }));
await expect('owner writes a basic lesson', false, () => setDoc(mine('basicLessons', 'process'), { problem: 'x' }));
await expect('owner writes a basics state with explain and lab dates', true, () =>
  setDoc(mine('basics', 'rules-check'), { ...basic, explainedAt: 2, labDoneAt: null }),
);
await expect('owner writes a basic lab', false, () => setDoc(mine('basicLabs', 'process'), { title: 'x' }));
await expect('owner creates a basic card', false, () => setDoc(mine('basicCards', '2000-01-01_process'), { prompt: 'x' }));
await deleteDoc(mine('basics', 'rules-check')).catch(() => {});

const track = {
  area: 'Cloud & security',
  rung: 'mid',
  startedAt: 1,
  endBy: 2,
  baseline: { levels: { dns: 1 }, drillAvg: null, openMistakeIds: [] },
  summary: null,
};
const trackDoc = { title: 'Cloud & security', kind: 'track', courseId: null, needs: [], checklist: [], order: 0.1, doneAt: 1, track };
await expect('owner writes a valid track', true, () => setDoc(mine('milestones', 'rules-check-track'), trackDoc));
await expect('owner writes a track with a bad rung', false, () =>
  setDoc(mine('milestones', 'rules-check-track'), { ...trackDoc, track: { ...track, rung: 'staff' } }),
);
await expect('owner puts a track on a learning milestone', false, () =>
  setDoc(mine('milestones', 'rules-check-track'), { ...trackDoc, kind: 'learning' }),
);
await deleteDoc(mine('milestones', 'rules-check-track')).catch(() => {});

// Personal analogies (PLAN-explain.md 6.2).
const analogy = { term: 'Retry storm', category: 'payments', plain: 'Many retries at once.', analogy: 'Everyone pressing redial at once.', createdAt: 1, updatedAt: 1 };
await expect('owner writes a valid analogy', true, () => setDoc(mine('analogies', 'rules-check'), analogy));
await expect('owner reads an analogy', true, () => getDoc(mine('analogies', 'rules-check')));
await expect('owner updates an analogy', true, () => setDoc(mine('analogies', 'rules-check'), { ...analogy, plain: 'x', updatedAt: 2 }));
await expect('owner changes analogy createdAt', false, () => setDoc(mine('analogies', 'rules-check'), { ...analogy, createdAt: 9, updatedAt: 3 }));
await expect('owner writes an analogy with a bad category', false, () => setDoc(mine('analogies', 'rules-check-2'), { ...analogy, category: 'misc' }));
await expect('owner writes a too long analogy', false, () => setDoc(mine('analogies', 'rules-check-2'), { ...analogy, analogy: 'x'.repeat(501) }));
await expect('owner writes a too long term', false, () => setDoc(mine('analogies', 'rules-check-2'), { ...analogy, term: 'x'.repeat(121) }));
await expect('owner writes an analogy with an unknown key', false, () => setDoc(mine('analogies', 'rules-check-2'), { ...analogy, forBusiness: 'x' }));
await expect('owner writes an analogy without stamps', false, () => setDoc(mine('analogies', 'rules-check-2'), { term: 'x', category: 'payments', plain: '', analogy: 'y' }));
await expect('stranger reads owner analogy', false, () => getDoc(doc(stranger.db, 'users', me.uid, 'analogies', 'rules-check')));
await expect('owner deletes an analogy', true, () => deleteDoc(mine('analogies', 'rules-check')));
await expect('owner writes an explain rewrite', false, () => setDoc(mine('explainRewrites', 'x'), { rewrite: 'x' }));
await expect('owner reads explain rewrites', true, () => getDoc(mine('explainRewrites', 'x')));

// Interview prep.
const prepQ = {
  setId: 'rules-check', flow: 'cv', order: 1, cvRef: null, cvHash: null, text: 'Walk me through your CV.', intent: '',
  goodSignals: [], redFlags: [], checklist: ['impact'], stories: [], probes: [{ level: 1, text: 'Why?' }],
  status: 'active', origin: 'seed', context: '', pinned: null, revealedDay: null, studyNote: null, studiedAt: null,
  mark: 'none', tries: 0, lastAt: null, nextAt: null, lastReadyDay: null, readyStep: 0,
};
await expect('owner writes a prep question', true, () => setDoc(mine('prepQuestions', 'rules-check'), prepQ));
await expect('owner writes a prep question with a bad flow', false, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, flow: 'misc' }));
await expect('owner writes a prep question with a bad day', false, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, revealedDay: 'today' }));
await expect('owner writes a prep question with readyStep 3', false, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, readyStep: 3 }));
await expect('owner writes a prep question with an unknown key', false, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, blocklist: [] }));
await expect('stranger reads a prep question', false, () => getDoc(doc(stranger.db, 'users', me.uid, 'prepQuestions', 'rules-check')));
await expect('owner deletes a prep question', true, () => deleteDoc(mine('prepQuestions', 'rules-check')));
const prepSet = { title: 'Rules check', target: 'internal', persona: 'x', interviewDate: '2027-01-05' };
await expect('owner writes a prep set', true, () => setDoc(mine('prepSets', 'rules-check'), prepSet));
await expect('owner writes a prep set with a bad target', false, () => setDoc(mine('prepSets', 'rules-check'), { ...prepSet, target: 'both' }));
const jd = { company: 'Acme', role: 'DevOps Engineer', url: 'https://example.com/job', must: [{ id: 'm1', text: 'AWS', have: 'yes', qids: [], study: null }], brief: ['A bank.'] };
await expect('owner writes a target pack set', true, () => setDoc(mine('prepSets', 'rules-check'), { ...prepSet, status: 'active', jd }));
await expect('owner writes a set with a bad status', false, () => setDoc(mine('prepSets', 'rules-check'), { ...prepSet, status: 'done' }));
await expect('owner writes a pack with an unknown jd key', false, () => setDoc(mine('prepSets', 'rules-check'), { ...prepSet, jd: { ...jd, salary: '1' } }));
await expect('owner writes a prep question with a drill type', true, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, drillType: 'cost' }));
await expect('owner writes a prep question with a bad drill type', false, () => setDoc(mine('prepQuestions', 'rules-check'), { ...prepQ, drillType: 'say-no' }));
await deleteDoc(mine('prepQuestions', 'rules-check'));
await expect('owner deletes a prep set', true, () => deleteDoc(mine('prepSets', 'rules-check')));
// Keep any real imported source: write a test one, then put the old one back.
const savedSource = await getDoc(mine('prep', 'source'));
await expect('owner writes a valid prep source', true, () =>
  setDoc(mine('prep', 'source'), { version: 'rules-check', cv: [{ id: 'a', section: 'x', text: 'y', hash: '00000000' }], facts: ['f'], importedAt: 1 }),
);
if (savedSource.exists()) await setDoc(mine('prep', 'source'), savedSource.data());
else await deleteDoc(mine('prep', 'source'));
await expect('owner writes prep source under another id', false, () => setDoc(mine('prep', 'other'), { version: '1', cv: [], facts: [], importedAt: 1 }));
const savedSettings = await getDoc(mine('prep', 'settings'));
await expect('owner writes prep settings', true, () => setDoc(mine('prep', 'settings'), { internalShare: 80 }));
await expect('owner writes prep settings with share 85', false, () => setDoc(mine('prep', 'settings'), { internalShare: 85 }));
await expect('owner writes prep settings with an extra key', false, () => setDoc(mine('prep', 'settings'), { internalShare: 80, x: 1 }));
if (savedSettings.exists()) await setDoc(mine('prep', 'settings'), savedSettings.data());
else await deleteDoc(mine('prep', 'settings'));
await expect('owner writes prep source with a blocklist', false, () => setDoc(mine('prep', 'source'), { version: '1', cv: [], facts: [], importedAt: 1, blocklist: [] }));
await expect('owner writes a prep attempt', false, () => setDoc(mine('prepAttempts', 'x'), { qid: 'x' }));
await expect('owner reads prep attempts', true, () => getDoc(mine('prepAttempts', 'x')));
await expect('owner writes a prep mock', false, () => setDoc(mine('prepMocks', 'x'), { setId: 'x' }));

if (savedProfile.exists()) await setDoc(mine('meta', 'profile'), savedProfile.data());

await Promise.all(apps.map((a) => deleteApp(a)));
console.log(failed ? `\n${failed} check(s) failed` : '\nall rules checks passed');
process.exit(failed ? 1 : 0);
