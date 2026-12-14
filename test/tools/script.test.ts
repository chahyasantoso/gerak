import { describe, expect, it } from "vitest";
import { parseScript } from "../../src/tools/index.ts";

const steps = (step: unknown) =>
  parseScript(JSON.stringify({ follow: ["box"], bursts: [[step]] })).bursts[0]?.[0];

describe("E92: a scroll step in the page's own unit", () => {
  it("parses { scroll, of } to the same step as the share scroll / of", () => {
    expect(steps({ scroll: 1350, of: 1660, ms: 800, after: 40 })).toEqual(
      steps({ scroll: 1350 / 1660, ms: 800, after: 40 }),
    );
    expect(steps({ scroll: 0, of: 1660 })).toEqual(steps({ scroll: 0 }));
    expect(steps({ scroll: 1660, of: 1660, axis: "x" })).toEqual(steps({ scroll: 1, axis: "x" }));
  });

  it("throws naming both when of is not above 0 or scroll is outside 0 to of", () => {
    for (const bad of [
      { scroll: 10, of: 0 },
      { scroll: 10, of: -5 },
      { scroll: 1700, of: 1660 },
      { scroll: -1, of: 1660 },
      { scroll: "10", of: 1660 },
    ])
      expect(() => steps(bad)).toThrow(/"of" above 0 and "scroll" from 0 to "of"/);
  });

  it("keeps a share step without of as before", () => {
    expect(() => steps({ scroll: 1.2 })).toThrow(/share must be a number between 0 and 1/);
  });
});
