# Boot: tree-shakeable 3D, late writers, zero-churn opacity and startup audits

## Goal

Someone shipping a rich `gerak` and Three.js scroll page gets a small Stage 1 bundle without unused Three.js classes,
plugs code-split writers and custom pose keys into the one engine as later stages load, keeps shared 3D materials
uncloned while opaque, and sees boot long tasks, initial transfer bytes, LCP and non-composited overlays in
`gerak check --real --diagnostics` alongside first-frame guidance in `skills/gerak`.

The round comes from the DDC / RODA PageSpeed optimization pass (`plan/deferred-plan.md`, D83–D88), decided on
2026-12-28.

## Decisions

- **Every batch** passes `npm run check`, and `npm run check:browser` whenever it touches `src/`, `skills/` or a
  browser test.
- **API shapes below are the decisions.** If a test shows a shape cannot keep an invariant, the shape changes here
  first.

### B1: tree-shakeable Three.js type guards (D83)

In `src/three/writer.ts`, `ownBox`, `collectMeshes` and `captureMesh` identify Three.js object and material classes
through typed guard helpers over Three.js's boolean prototype flags (`isSkinnedMesh`, `isInstancedMesh`, `isMesh`,
`isPoints`, `isLine`, `isSprite`, `isMaterial`), with `SkinnedMesh`, `InstancedMesh`, `Mesh`, `Points`, `Line`,
`Sprite` and `Material` imported as types only (`import type`).

- `SkinnedMesh` and `InstancedMesh` are checked before `Mesh`, matching their prototype hierarchy.
- `dist/three/writer.js` keeps runtime imports only for constructors it instantiates (`Box3`, `Euler`, `Object3D`,
  `Quaternion`, `Vector3`).

### B2: defer Three.js material cloning until `opacity < 1` (D85)

In `src/three/writer.ts`, writing `opacity: 1` (or an opacity clamped to `1`, or omitting `opacity`) never clones or
replaces a mesh's `material`.

- `captureMesh` runs only when effective opacity `u < 1`.
- Once a mesh has been captured by an earlier fade, returning to `u === 1` restores its captured `baseOpacity` and
  `baseTransparent` on the clone without re-cloning; if the app replaced `mesh.material` while opaque (`u === 1`),
  the stale clone is released and the new material stays uncloned until the next `u < 1`.
- `detach()` and `dispose()` restore original materials and dispose clones as before.

### B3: late-registered writers and dynamic `custom` keys (D84)

Code-split pages keep one engine without Stage 2 stubs in Stage 1:

- **`createWriterRouter<N = unknown>()`** in `gerak/dom` (re-exported by `gerak/browser`) returns a `WriterRouter<N>`:
  a `Writer<N>` with `add(is, writer)` returning an idempotent remove function.
  - Routes are checked in registration order; the first matching `is(node)` handles `write`, `cut` and `detach`
    (forwarding `{ keep }`).
  - `write` on a node matching no route throws a `TypeError`; `cut` and `detach` with no matching route do nothing.
  - `flush()` calls `writer.flush?.()` once per distinct registered writer in registration order.
  - `dispose()` is idempotent, calls `writer.dispose?.()` once per distinct registered writer, and clears routes.
    Subsequent `write` throws `"gerak: write after dispose"`, and subsequent `add` throws `"gerak: add after dispose"`.
  - Removing a route stops forwarding to it without disposing the writer.
- **`addCustom(writers)`** on `DomWriter<N>` (`createDomWriter`) and `ThreeWriter` (`createThreeWriter`, exported from
  `gerak/three`):
  - Takes `Readonly<Record<string, PropertyWriter<N>>>` (DOM) or `Readonly<Record<string, ThreePropertyWriter>>`
    (Three.js), the same shape as `options.custom`.
  - After `dispose()`, throws `"gerak: addCustom after dispose"`.
  - Subsequent writes treat added keys identically to keys passed at creation: exclusive delegation, overriding
    built-ins of the same name, clearing/restoring on drop (on DOM, a previously written `--key` CSS var is cleared
    automatically on the next write).

### B4: startup / boot-budget audit in `gerak check` (D87)

Under `gerak check --real --diagnostics`, `realSession` installs a `BOOT_OBSERVER` init script (`src/tools/boot.ts`)
before navigation and reads it once after `loaded()`, before burst 0, populating `diagnostics.real.boot` (info-only,
never decides `clean`):

- **`longTasks`**: `{ count, maxMs, blockingMs }` from `PerformanceObserver("longtask", { buffered: true })`, where
  `blockingMs` sums `Math.max(0, duration - 50)`.
- **`transfer`**: `{ bytes, requests, byType, largest }` from `navigation` and `resource` performance entries
  (`transferSize > 0 ? transferSize : encodedBodySize`), with `largest` listing up to 5 heaviest resources.
- **`lcp`**: optional `{ ms, element }` from the latest `largest-contentful-paint` entry before burst 0.
- **`nonComposited`**: up to 20 active initial `document.getAnimations()` entries animating properties outside the
  compositor set (`transform`, `opacity`, `translate`, `scale`, `rotate`, `offset*`), naming `{ element, property,
  animation }`.

### B5: `writer.drawing("none")` network caveat and boot-budget skills (D86, D88)

- **D86 stays a documented pattern, not a runtime helper:** asset loading remains the site's own job; changing
  `drawing("none")` from `visibility: hidden` would break layout reads and `"near"` observers. `docs/engine.md`
  (`writer.drawing` and `On a phone`) and `skills/gerak/references/phone.md` state clearly that `"none"` frees GPU
  memory only, not network downloads, and document the cold / warm / on pattern (`data-src` + `[data-warm]`).
- **D88:** `skills/gerak/references/phone.md` adds a concise "First frame" section and `skills/gerak/references/3d.md`
  adds a concise "Boot budget" section covering two-stage boot, Stage 1 WebGL shader/geometry/DPR budget, per-frame
  compile yields, per-act asset warming and composited overlays. Every `SKILL.md` stays at most 100 lines and passes
  `E69` and `E123`.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E124 | `createThreeWriter` computes `ownBox` identically for `Mesh`, `InstancedMesh`, `SkinnedMesh`, `Points`, `Line` and `Sprite` without runtime-importing those classes or `Material` in `dist/three/writer.js`. | `three` (`writer.ts`) | `test/three/writer.test.ts` |
| E125 | `createWriterRouter().add(is, writer)` routes `write`, `cut` and `detach` (with `{ keep }`) in order, flushes and disposes each distinct registered writer once, throws on unmatched `write` or post-dispose `write`/`add`; `addCustom` on `createDomWriter` and `createThreeWriter` handles subsequent writes identically to creation-time `custom` and throws after `dispose`. | `dom` (`index.ts`), `three` (`writer.ts`) | `test/dom/writer.test.ts`, `test/dom/e8-dom-browser.test.ts`, `test/dom/types.test.ts`, `test/three/writer-custom.test.ts` |
| E126 | Writing `opacity: 1` (or omitting `opacity`) in `createThreeWriter` preserves strict `mesh.material === original` identity; cloning happens only when effective opacity `< 1`, returning to `1` keeps the single clone without re-cloning, and `detach()`/`dispose()` restore originals. | `three` (`writer.ts`) | `test/three/writer.test.ts` |
| E127 | `gerak check --real --diagnostics` reports `diagnostics.real.boot` (`longTasks`, `transfer`, `lcp`, `nonComposited`) from navigation start through load completion without affecting `clean`; plain virtual checks and `--real` without `--diagnostics` leave it absent. | `tools` (`boot.ts`, `page.ts`, `commands.ts`) | `test/tools/boot.test.ts`, `test/tools/check-boot-browser.test.ts` |
| E128 | `docs/engine.md` and `skills/gerak/references/phone.md` state that `writer.drawing(node, "none")` frees GPU layers only and does not stop asset fetches; `phone.md` and `3d.md` document first-frame and WebGL boot budgets while satisfying `E48`, `E69`, `E93` and `E123`. | `docs`, `skills/` | `test/tools/docs.test.ts`, `test/tools/skills.test.ts`, `test/tools/skill-examples.test.ts` |

## Status

- [x] B1: Three.js `is*` guards and type-only imports (D83); E124.
- [x] B2: Defer Three.js material cloning until `opacity < 1` (D85); E126.
- [x] B3: `createWriterRouter` and `addCustom` on DOM and Three.js writers (D84); E125.
- [x] B4: Startup / boot-budget audit in `gerak check --real --diagnostics` (D87); E127.
- [x] B5: `writer.drawing("none")` caveat and first-frame / WebGL boot-budget docs & skills (D86, D88); E128.
