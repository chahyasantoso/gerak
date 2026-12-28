# Agent instructions

Rules only. Nothing here narrates: no incident story, no history, no rationale. A rule worth keeping
is one line, and a rule this file does not carry is not a rule.

## Read these first, in this order

1. [docs/SESSION-STATUS.md](docs/SESSION-STATUS.md) is the only document allowed to claim what has
   landed, apart from [CHANGELOG.md](CHANGELOG.md), and it states current state only. Rewrite the entry your
   slice makes stale rather than appending one beside it, and verify a claim against the pull request or the
   tree before writing it.
2. [plan/deferred-plan.md](plan/deferred-plan.md) is the backlog, each item
   with a decision, a status and its trigger ([plan/gorengan-plan.md](plan/gorengan-plan.md),
   [plan/kite-plan.md](plan/kite-plan.md),
   [plan/lifecycle-plan.md](plan/lifecycle-plan.md), [plan/skills-plan.md](plan/skills-plan.md),
   [plan/writers-plan.md](plan/writers-plan.md), [plan/check-plan.md](plan/check-plan.md),
   [plan/motion-check-plan.md](plan/motion-check-plan.md), [plan/gaps-plan.md](plan/gaps-plan.md),
   [plan/timing-plan.md](plan/timing-plan.md), [plan/reach-plan.md](plan/reach-plan.md),
   [plan/boot-plan.md](plan/boot-plan.md), [plan/first-input-plan.md](plan/first-input-plan.md) and
   [plan/engine-plan.md](plan/engine-plan.md) are complete); [plan/review-plan.md](plan/review-plan.md)
   lists the review's cuts and speed-ups, built and left.
3. The agent skills shipped to users live in `skills/`; `test/tools/skills.test.ts` checks every name they use.

## Reference

- `C:\Data\dev\motion5\motion5` is the previous repository. Copy from it only what the plan names, each piece
  with its tests; never import from it.
- `C:\Data\dev\motion5\agent-cost-jar-measure` holds the jar brief, the defect script and the plain baseline
  for the measure.
- `C:\Data\dev\gerak-measure` is the measure harness (briefs, scorers and their tests, `count.py`, results); its
  scorers import `../gerak/dist/tools/`, so build gerak before running them.

## Rules

- Write the invariant first, name its single owner, and add the test that fails without the change.
- One owner per question. Two owners for one question is the defect this project cares most about.
- Read a closed union with an exhaustive `switch` when its members need different handling or the
  union may grow, never with a predicate chain or a ternary whose else arm nobody wrote down. A check
  for one member is fine where every other member, now and later, means "not this".
- No `any` and no unchecked cast.
- Never weaken a failing test, and delete a gate's test only in the commit that deletes the gate.
- A comment states behavior, in at most 3 lines and 200 characters, and cites nothing: no issue
  number, decision record, phase, slice or history reference.
- Prettier formats code, not markdown: run `npm run format` before committing.
- `npm run check` runs the format check, the typechecks, the build and the unit tests; run it before committing.
- `npm run check:browser` runs the tests that launch Chromium (`*-browser.test.ts`); run it too when a change touches
  `src/` or a browser test or its pages.
- No measure harness, brief, scorer or scorer test lives in this repository; they live in `C:\Data\dev\gerak-measure`.
- A test that launches Chromium is named `*-browser.test.ts`; a test that spawns a process gives it a `timeout`.
- `npm run reference` rewrites the moves section of `docs/engine.md` from the source; run it after changing a
  move's types or comments.
- Never mix a formatting pass with a behavior change.
- `CHANGELOG.md` owns what each update changed for a user of gerak: a pull request that changes that adds its lines there,
  in plain words, newest first, with no invariant or backlog numbers.
- A plan holds current decisions only; git holds its revisions.
- A plan's goal opens with who uses it and what they do with it, in one or two sentences, before what the code does.
- Write and edit files with the file tools, not a shell heredoc.
