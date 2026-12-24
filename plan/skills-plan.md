# Skills: what an agent reads to build with gerak

## Goal

An agent asked to make something move with `gerak` loads a short skill that gives it the workflow and sends it to
the one reference for its task, so it uses the piece `gerak` has at the moment it would write its own, without
carrying the whole reference.

Today `AGENTS.user.md` tells an agent to read `engine.md` (about 40k characters, ordered by export) whole. The reef
site wrote six pieces `gerak` already has (`deferred-plan.md` D30) and met the `visible` trap that `engine.md` states
only as a rest fact: a need ("a full-viewport quad") does not lead to its name (`viewSize3d`). HyperFrames (HeyGen's
HTML-to-video framework) ships nine task skills of 40 to 100 lines, each with a "what to read" table mapping a kind of
request to one reference file, and keeps its human docs as a separate lookup. Built last, after `check-plan.md` and
`writers-plan.md`, so the skills name what they add. Backlog entries: `deferred-plan.md` D29, D30, D33.

## Decisions

- **`gerak`, the core skill** ("read first to make anything move with gerak"), at most 100 lines: the workflow
  (motion in a module, the motion check, the browser check for looks and wiring), the rules (one engine; never write
  `transform` or `opacity` on a node the engine moves), and a "what to read" table.
- **References by task**, beside the core skill: `scroll.md`, `3d.md`, `particles.md`, `timeline-reel.md`, and those of
  [reach-plan.md](reach-plan.md) (R6), which also show whole files that tests run. Each row
  names a need and its export ("a full-viewport quad: `viewSize3d`"). A reference says how pieces go together and
  sends the agent to `gerak docs <name>` for each entry; it never restates one. Their content starts from:
  - D16's list and D30's six facts: a page-wide progress is `scrollValue` with no `section`; smooth a source once and
    share the signal; a full-viewport quad is `viewSize3d` at the plane's depth; a path in viewport px drawn in 3D is
    `along` plus `unproject3d`; a scroll-linked `clip-path` is `createDomWriter` `custom`; a writer for
    `window.scrollY` is a custom `Writer`; a piecewise-linear map of a value is `keyframes` with `scrub` if a value run
    takes it (checked when written).
  - D29's fixed-canvas facts and D25's `visible` rule, named in `3d.md` as one line each that sends the agent to
    `engine.md` (3D), which states them.
- **`gerak-check`**: which check to run when, and how to read the report ("0 followed means nothing was checked";
  "clean is not a reason to ship: look at the sheet"). Each failure and its fix stay in `engine.md` (Checking a page),
  which the skill sends the agent to.
- **Format.** The skills are Agent Skills: a folder with `SKILL.md`, whose front matter carries `name` and a
  `description` that says what the skill does and every situation it is for (making anything move, scroll-driven
  motion, a Three.js or canvas scene, a reel, checking motion), worded so an agent reaches for it unasked. The body
  explains why behind each rule instead of writing it in capitals, and each reference row says when to read it.
- **Layout.** `skills/gerak/SKILL.md`, `skills/gerak/references/*.md` and `skills/gerak-check/SKILL.md` in the
  repository, shipped in the package's `files`.
- **One owner per question.** `engine.md` owns what each export does and each check failure's fix; the skills own the
  workflow and the route from a need to an export. A skill sends the agent to `gerak docs <name>` and never restates
  an entry.
- **Facts checked when written.** Each "how pieces go together" claim is run in a scratch script before it goes in.
- `engine.md` stays the one complete reference, read through `gerak docs`. `AGENTS.user.md` shrinks to "install the
  skills, then read the `gerak` skill"; its rules move into the core skill.
- `npx gerak skills` installs or refreshes them in `.claude/skills/`, or in `--dir <path>` for another agent; it
  writes only the gerak skills' own folders. `npx gerak skills --check` exits 1 and lists each installed file that
  differs or is missing.
- Task skills (`gerak-page`, `gerak-reel`) come only when the core skill outgrows 100 lines.
- No agent runs with and without the skills in this plan: that is a measure, and it lives in the measure harness when
  the owner asks for one.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E69 | Every `gerak docs <name>` a skill mentions resolves, every relative link exists, and every backticked name is an export, a docs entry, a CLI flag or script field, or on the test's short allowlist (pose keys, CSS properties); each `SKILL.md` has `name` and `description` front matter and is at most 100 lines; `npx gerak skills` writes the shipped skills byte for byte and `--check` exits 1 when an installed one differs. | `tools` (skills), `skills/` | `skills.test.ts` |

## Status

- [x] Core skill, references and `gerak-check` written.
- [x] `npx gerak skills` and `--check`; E69.
- [x] `AGENTS.user.md` shrunk.
- [ ] Shown by the next measure the owner asks for: fewer helpers written that `gerak` has.
