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
- **References by task**, beside the core skill: `scroll.md`, `3d.md`, `particles.md`, `timeline-reel.md`. Each row
  names a need and its export ("a full-viewport quad: `viewSize3d`"). A reference says how pieces go together and
  sends the agent to `gerak docs <name>` for each entry; it never restates one. Their content starts from:
  - D16's list and D30's six facts: a page-wide progress is `scrollValue` with no `section`; smooth a source once and
    share the signal; a full-viewport quad is `viewSize3d` at the plane's depth; a path in viewport px drawn in 3D is
    `along` plus `unproject3d`; a scroll-linked `clip-path` is `createDomWriter` `custom`; a writer for
    `window.scrollY` is a custom `Writer`; a piecewise-linear map of a value is `keyframes` with `scrub` if a value run
    takes it (checked when written).
  - D29's fixed-canvas facts and D25's `visible` rule, in `3d.md`.
- **`gerak-check`**: which check to run when, how to read the report ("0 followed means nothing was checked";
  "clean is not a reason to ship: look at the sheet"), and `check-plan.md`'s failures with their fixes.
- `engine.md` stays the one complete reference, read through `gerak docs`. `AGENTS.user.md` shrinks to "install the
  skills, then read the `gerak` skill".
- `npx gerak skills` installs or refreshes them in the project; `npx gerak skills --check` reports stale ones.
- Task skills (`gerak-page`, `gerak-reel`) come only when the core skill outgrows 100 lines.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E69 | Every export, reference file and `gerak docs` name a skill mentions exists; each `SKILL.md` is at most 100 lines; `npx gerak skills` writes the shipped skills byte for byte and `--check` exits 1 when an installed one differs. | `tools` (skills), `skills/` | `skills.test.ts` |

## Status

- [ ] Core skill, references and `gerak-check` written.
- [ ] `npx gerak skills` and `--check`; E69.
- [ ] `AGENTS.user.md` shrunk.
- [ ] Shown by the next measure the owner asks for: fewer helpers written that `gerak` has.
