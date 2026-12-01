import { desk } from "@/test/fixtures";
import { liveFlags, takeLine, withoutTakeLine } from "./guard";
import { onPlatforms, platformOn, xOn } from "./platforms";
import { quickActions } from "./studio/prompt";

describe("platforms switched on", () => {
  it("reads X as off only when the settings say so", () => {
    expect(xOn(desk({ settings: { platforms: { x: { enabled: false } } } }))).toBe(false);
    expect(xOn(desk({ settings: { platforms: { x: { enabled: true } } } }))).toBe(true);
    expect(xOn(desk({ settings: {} }))).toBe(true); // an older desk.json: X was on then
    expect(onPlatforms(desk({ settings: { platforms: { x: { enabled: false } } } }))).toEqual(["linkedin"]);
    expect(platformOn(null, "linkedin")).toBe(true);
  });

  it("offers nothing for X in the Studio when it's off", () => {
    const labels = (x: boolean) => quickActions({ hasPost: false, shared: false, card: false, x }).map((a) => a.label);
    expect(labels(true)).toContain("X post");
    expect(labels(false)).not.toContain("X post");
    expect(labels(false)).not.toContain("X thread");
    expect(quickActions({ hasPost: true, platform: "linkedin", shared: false, card: false, x: false }).map((a) => a.label)).not.toContain("X version");
  });
});

describe("the spot for his take", () => {
  const draft = "OpenAI shipped an agent platform with approvals.\n\nBanks are piloting it.\n\n[Your take: what approvals cost you in production]";
  it("is found, flagged and kept out of the other checks", () => {
    expect(takeLine(draft)).toBe("[Your take: what approvals cost you in production]");
    expect(withoutTakeLine(draft)).toBe("OpenAI shipped an agent platform with approvals.\n\nBanks are piloting it.");
    const flags = liveFlags({ text: draft, evidence: "", guardTerms: [], avoid: [], bait: [], external: true });
    expect(flags.take).toHaveLength(1);
    expect(liveFlags({ text: withoutTakeLine(draft), evidence: "", guardTerms: [], avoid: [], bait: [], external: true }).take).toEqual([]);
    expect(takeLine("A post that says [Your take: inline] mid-sentence.")).toBeNull();
  });
});
