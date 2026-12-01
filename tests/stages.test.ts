import { describe, expect, it } from "vitest";
import { stageStates } from "../src/lib/logic/stages";
describe("event stages", () => {
  it("running: uploaded and invited are done, collecting is the ONE current step, final is upcoming", () => {
    const s = stageStates("running"); expect(s.map((x) => x.state)).toEqual(["done", "done", "current", "upcoming"]); expect(s.filter((x) => x.state === "current")).toHaveLength(1);
  });
  it("closed and approved: everything is done", () => { for (const st of ["closed", "approved"]) expect(stageStates(st).every((x) => x.state === "done")).toBe(true); });
  it("stopped: collecting shows stopped and the final headcount is not reached", () => { const s = stageStates("stopped"); expect(s[2]!.state).toBe("stopped"); expect(s[3]!.state).toBe("upcoming"); });
  it("four named stages in order", () => expect(stageStates("running").map((x) => x.label)).toEqual(["List uploaded", "Invitations sent", "Collecting replies", "Final headcount sent"]));
});
