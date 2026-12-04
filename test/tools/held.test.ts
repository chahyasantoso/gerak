import { describe, expect, it } from "vitest";
import { heldOverTextIn } from "../../src/tools/held.ts";
import type { Drawn, Frame } from "../../src/tools/page.ts";

const ENTRY: Drawn = {
  x: 50,
  y: 40,
  width: 20,
  height: 10,
  opacity: 1,
  hidden: false,
  leaving: false,
  from: "follow",
};

const TITLE = 'h2#title "Reef life"';
const BODY = 'p "Corals grow"';

/** One read per entry: its time, scroll and the texts key `a` covers; the scroll range is 1000. */
function frames(reads: readonly [number, number, readonly string[]][]): Frame[] {
  return reads.map(([t, scrollY, texts]) => ({
    t,
    seen: {},
    scrollY,
    scrollRange: 1000,
    drawn: { a: ENTRY },
    covers: texts.length === 0 ? {} : { a: texts.map((name) => ({ id: idOf(name), name })) },
  }));
}

/** Each text name stands for one element, by a fixed id. */
function idOf(name: string): number {
  return [TITLE, BODY].indexOf(name);
}

describe("heldOverTextIn: a followed node covering text, held across reads", () => {
  it("gives one finding for a run longer than holdMs, at its first read", () => {
    const { findings, info } = heldOverTextIn(
      frames([
        [0, 0, []],
        [100, 0, [TITLE]],
        [300, 0, [TITLE]],
        [500, 0, [TITLE]],
        [600, 0, []],
      ]),
      "overlapping",
      {},
    );
    expect(info).toEqual([]);
    expect(findings).toEqual([
      {
        kind: "heldOverText",
        pass: "overlapping",
        node: "a",
        box: { x: 40, y: 35, width: 20, height: 10 },
        at: 100,
        scrollY: 0,
        detail: `held over ${TITLE} for 400 ms, 0% of the scroll`,
      },
    ]);
  });

  it("gives one finding for a short run that travels beyond holdScroll", () => {
    const { findings, info } = heldOverTextIn(
      frames([
        [0, 0, [TITLE]],
        [50, 80, [TITLE]],
      ]),
      "slow",
      {},
    );
    expect(info).toEqual([]);
    expect(findings.map((f) => f.detail)).toEqual([
      `held over ${TITLE} for 50 ms, 8% of the scroll`,
    ]);
  });

  it("sums the scroll travelled read to read, so down and back counts both ways", () => {
    const { findings } = heldOverTextIn(
      frames([
        [0, 0, [TITLE]],
        [30, 40, [TITLE]],
        [60, 0, [TITLE]],
      ]),
      "overlapping",
      {},
    );
    expect(findings.map((f) => f.detail)).toEqual([
      `held over ${TITLE} for 60 ms, 8% of the scroll`,
    ]);
  });

  it("gives info for a one-read run", () => {
    const { findings, info } = heldOverTextIn(
      frames([
        [0, 0, []],
        [16, 0, [TITLE]],
        [32, 0, []],
      ]),
      "overlapping",
      {},
    );
    expect(findings).toEqual([]);
    expect(info.map((f) => f.at)).toEqual([16]);
  });

  it("gives one finding per covered text", () => {
    const { findings } = heldOverTextIn(
      frames([
        [0, 0, [TITLE, BODY]],
        [400, 0, [TITLE, BODY]],
      ]),
      "overlapping",
      {},
    );
    expect(findings.map((f) => f.detail.split(" for ")[0])).toEqual([
      `held over ${TITLE}`,
      `held over ${BODY}`,
    ]);
  });

  it("reads holdMs and holdScroll from the script", () => {
    const reads = frames([
      [0, 0, [TITLE]],
      [400, 80, [TITLE]],
    ]);
    expect(heldOverTextIn(reads, "overlapping", { holdMs: 500, holdScroll: 0.1 }).findings).toEqual(
      [],
    );
  });
});
