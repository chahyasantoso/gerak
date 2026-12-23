import { describe, expect, it } from "vitest";
import { checkPage, parseScript } from "../../src/tools/index.ts";
import { ROOT } from "./fixtures.ts";

const CASES = [
  { which: "three", name: "orb", detail: "visible is false" },
  { which: "opacity", name: "faded", detail: "opacity is 0.3" },
  { which: "display", name: "hid", detail: "display is none" },
] as const;

function followed(name: string) {
  return parseScript(JSON.stringify({ follow: ["mover", name], bursts: [[]], settle: 800 }));
}

const page = (which: string, mode: string) =>
  `test/tools/pages/drawn.html?case=${which}&mode=${mode}`;

describe("E60: a followed node drawn unlike its written pose", () => {
  for (const { which, name, detail } of CASES) {
    it(`gives one drawnDiffers finding for ${which}, with name, box, time and scroll`, async () => {
      const report = await checkPage(ROOT, page(which, "conflict"), followed(name));

      expect(report.errors).toEqual([]);
      expect(report.findings).toHaveLength(1);
      const [finding] = report.findings;
      expect(finding?.kind).toBe("drawnDiffers");
      expect(finding?.node.startsWith(`${name}#`)).toBe(true);
      expect(finding?.detail).toContain(detail);
      expect(finding?.detail).not.toContain("set by");
      expect(finding?.box).toEqual(expect.objectContaining({ width: expect.any(Number) }));
      expect(finding?.at).toBe(0);
      expect(finding?.scrollY).toBe(0);
      expect(report.clean).toBe(false);
    });

    it(`gives none for ${which} without the conflict`, async () => {
      const report = await checkPage(ROOT, page(which, "none"), followed(name));

      expect(report.findings).toEqual([]);
      expect(report.info).toEqual([]);
      expect(report.clean).toBe(true);
    });

    it(`gives info, not a finding, for ${which} held one read only`, async () => {
      const report = await checkPage(ROOT, page(which, "blip"), followed(name));

      expect(report.findings).toEqual([]);
      expect(report.info.map((f) => f.kind)).toEqual(["drawnDiffers"]);
      expect(report.clean).toBe(true);
    });
  }

  it.each([
    {
      which: "transition",
      names: ["the CSS transition on opacity", "the CSS transition on transform"],
    },
    { which: "animation", names: ['the CSS animation "pulse"'] },
    { which: "script", names: ['the script animation "glow"'] },
  ])("E107: names the $which that sets the property", async ({ which, names }) => {
    const report = await checkPage(ROOT, page(which, "conflict"), followed("faded"));

    expect(report.errors).toEqual([]);
    const finding = report.findings.find((f) => f.kind === "drawnDiffers");
    for (const name of names) expect(finding?.detail).toContain(`set by ${name}`);
  });

  it("gives none for a Three.js object hidden by visible while out of view", async () => {
    const report = await checkPage(ROOT, page("offscreen", "conflict"), followed("orb"));

    expect(report.findings).toEqual([]);
    expect(report.info).toEqual([]);
  });

  it("reads a group whose only mesh is hidden as hidden, with no drawn box", async () => {
    const script = parseScript(
      JSON.stringify({
        follow: ["mover", "pod"],
        bursts: [[{ probe: "start", after: 0 }]],
        settle: 400,
      }),
    );
    const report = await checkPage(ROOT, page("three", "none"), script);
    const pod = Object.entries(report.probes?.start ?? {}).find(([key]) => key.startsWith("pod#"));

    expect(pod?.[1]).toEqual(expect.objectContaining({ hidden: true, width: 0, height: 0 }));
    expect(report.findings).toEqual([]);
  });
});
