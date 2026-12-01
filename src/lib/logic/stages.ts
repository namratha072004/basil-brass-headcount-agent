// The four stages of an event and which one is current. Pure: status in, states out.
export type StageState = "done" | "current" | "upcoming" | "stopped";
export interface Stage { key: "uploaded" | "invited" | "collecting" | "final"; label: string; state: StageState }

export function stageStates(status: string): Stage[] {
  const closed = status === "closed" || status === "approved";
  const stopped = status === "stopped" || status === "superseded";
  return [
    { key: "uploaded", label: "List uploaded", state: "done" },
    { key: "invited", label: "Invitations sent", state: "done" },
    { key: "collecting", label: "Collecting replies", state: stopped ? "stopped" : closed ? "done" : "current" },
    { key: "final", label: "Final headcount sent", state: closed ? "done" : "upcoming" },
  ];
}
