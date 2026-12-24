import { describe, expect, it } from "vitest";
import { envelopeAt, type FadeEvent } from "../../src/core/envelope.ts";

const NONE = Number.NEGATIVE_INFINITY;

describe("a lane's release envelope", () => {
  it("fades to 0 over the release's ms, then empties the lane at that time", () => {
    const events: FadeEvent[] = [{ kind: "release", at: 100, ms: 200, seq: 0 }];

    expect(envelopeAt(events, 99, NONE)).toEqual({
      weight: 1,
      travel: 1,
      epoch: NONE,
      fading: false,
    });
    expect(envelopeAt(events, 200, NONE)).toEqual({
      weight: 0.5,
      travel: 0.5,
      epoch: NONE,
      fading: true,
    });
    expect(envelopeAt(events, 300, NONE)).toEqual({
      weight: 1,
      travel: 1,
      epoch: 300,
      fading: false,
    });
  });

  it("turns back up at the same rate when a run starts during the fade", () => {
    const events: FadeEvent[] = [
      { kind: "release", at: 100, ms: 200, seq: 0 },
      { kind: "start", at: 200, seq: 1 },
    ];

    expect(envelopeAt(events, 250, NONE).weight).toBeCloseTo(0.75, 12);
    expect(envelopeAt(events, 300, NONE)).toEqual({
      weight: 1,
      travel: 1,
      epoch: NONE,
      fading: false,
    });
  });

  it("leaves a run started after the lane emptied at full weight", () => {
    const events: FadeEvent[] = [
      { kind: "release", at: 0, ms: 100, seq: 0 },
      { kind: "start", at: 150, seq: 1 },
    ];

    expect(envelopeAt(events, 200, NONE)).toEqual({
      weight: 1,
      travel: 1,
      epoch: 100,
      fading: false,
    });
  });

  it("empties the lane at once for a release of 0 ms", () => {
    const events: FadeEvent[] = [{ kind: "release", at: 40, ms: 0, seq: 0 }];

    expect(envelopeAt(events, 40, NONE)).toEqual({
      weight: 1,
      travel: 1,
      epoch: 40,
      fading: false,
    });
  });

  it("leaves at once for what travels when it is still, and fades the rest", () => {
    const events: FadeEvent[] = [
      { kind: "release", at: 100, ms: 200, still: true, seq: 0 },
      { kind: "start", at: 200, seq: 1 },
    ];

    expect(envelopeAt(events, 99, NONE)).toMatchObject({ weight: 1, travel: 1 });
    expect(envelopeAt(events, 150, NONE)).toMatchObject({ weight: 0.75, travel: 0 });
    expect(envelopeAt(events, 250, NONE)).toMatchObject({ weight: 0.75, travel: 1 });
  });
});
