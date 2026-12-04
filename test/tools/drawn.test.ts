import { describe, expect, it } from "vitest";
import { drawnDiffersIn } from "../../src/tools/drawn.ts";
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

/** Frames at 10 ms apart; each letter is a read, `d` where key `a` differs, `-` where it does not. */
function frames(reads: string): Frame[] {
  return [...reads].map((read, i) => ({
    t: i * 10,
    seen: {},
    scrollY: 5,
    drawn: { a: read === "d" ? { ...ENTRY, differs: "hidden" } : ENTRY },
  }));
}

describe("drawnDiffersIn: drawn differs from written, held across reads", () => {
  it("gives one finding for a run of 2 reads, at its first read", () => {
    const { findings, info } = drawnDiffersIn(frames("-dd-"), "overlapping");
    expect(info).toEqual([]);
    expect(findings).toEqual([
      {
        kind: "drawnDiffers",
        pass: "overlapping",
        node: "a",
        box: { x: 40, y: 35, width: 20, height: 10 },
        at: 10,
        scrollY: 5,
        detail: "hidden",
      },
    ]);
  });

  it("gives info for a single read", () => {
    const { findings, info } = drawnDiffersIn(frames("-d-"), "slow");
    expect(findings).toEqual([]);
    expect(info.map((f) => f.at)).toEqual([10]);
  });

  it("gives one finding per separate run, including one open at the end", () => {
    const { findings } = drawnDiffersIn(frames("dd--ddd"), "overlapping");
    expect(findings.map((f) => f.at)).toEqual([0, 40]);
  });

  it("gives nothing for a key that never differs", () => {
    expect(drawnDiffersIn(frames("----"), "overlapping")).toEqual({ findings: [], info: [] });
  });
});
