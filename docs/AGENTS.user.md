# Agent instructions

This project moves its elements with gerak.

- If `npx gerak` is not found, install gerak from its folder: `npm run build` in gerak, then
  `npm install <path to gerak>` here. npm links the folder, so `npx gerak` and the `gerak/*` imports resolve.
- Run `npx gerak skills` once (it installs the gerak skills into `.claude/skills`; `--dir <path>` for another
  agent's folder), then read the `gerak` skill before writing any motion. It gives the workflow, the rules and which
  reference to read for the task.
- `npx gerak skills --check` exits 1 when the installed skills differ from the installed gerak version; run
  `npx gerak skills` again after upgrading gerak.
