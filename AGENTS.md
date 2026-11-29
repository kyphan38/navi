# Agent instructions (navi)

Workspace rules in `../AGENTS.md` also apply (small files, English in code, no em dash, no co-author, minimal UI copy).

navi helps one engineer grow: daily drills, a course plan, terms and a
roadmap map. A static Next.js PWA that talks straight to Firestore. The only
server code is Cloud Functions for AI (from P1) - data is protected by
`firestore.rules`.

## Read first

- `PLAN-navi.md` - invariants, data model, phases. Follow it phase by phase.
  Do not change an invariant without asking the owner.
- Keep it minimal. New ideas go to "Để sau" in the plan, not into the code.

## Scope: which app keeps which terms

Owner decision (2026-11-15), shared with cogi:

- cogi: terms about thinking and reasoning (from "Learn first" in exercises).
- navi: terms about work and tech (career, engineering, AI).
- English vocabulary: Anki, not an app.

Do not add thinking/reasoning terms or English vocabulary review to navi.

## Git commits

Format: `<type>(<scope>): <summary>` (Conventional Commits, imperative,
lowercase, no trailing period, <= 72 chars). Add a short body for
non-trivial changes.

Commit only. Do not push unless explicitly asked.

## Code layout: keep files small
- Firestore and Cloud Function calls live in `src/lib/` (`repo.ts`, `ai.ts`), not in
  components.

## Plain English

All UI text and every AI prompt use simple English (IELTS 6.0-6.5): short
sentences, common words, a plain explanation the first time a hard term
appears. See section 4 of the plan.

## UI copy: as little as possible
- In-app guide pages are the exception to minimal UI copy (`src/app/(main)/guide/page.tsx`). Update it with every feature change.

## Map
- Data & client calls: `src/lib/repo.ts`, `src/lib/ai.ts`, `src/types/`.
- Screens: `src/app/(main)/{page,drill,basics,learn,terms,interview,career,news,map,review,ask,settings,guide}/page.tsx`.
- Cloud Functions (all AI & RSS): `functions/src/{index,drills,basics,terms,interview,career,senior,news,month}.ts` (pure prompt/parser files tested in `test/`).

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know
This version has breaking changes - APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
