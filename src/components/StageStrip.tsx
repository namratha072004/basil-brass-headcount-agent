import { stageStates, type StageState } from "@/lib/logic/stages";
import { nextMark, nowPct, type Mark } from "@/lib/logic/timeline";
import Countdown from "./Countdown";

const ICON: Record<StageState, [string, string]> = { done: ["✓", "done"], current: ["●", "in progress"], upcoming: ["○", "not yet"], stopped: ["■", "stopped"] };

/** The event's timeline: current stage in words, a live countdown to the close, four stages, one clean progress rail, reminder chips.
 *  Every time comes from the event's OWN gap and window. Status is always icon + text, never colour alone. */
export default function StageStrip({ marks, fmt, now, startedAt, windowMin, closesAt, status }: { marks: Mark[]; fmt: (d: Date) => string; now: Date; startedAt: Date; windowMin: number; closesAt: Date; status: string }) {
  const stages = stageStates(status); const running = status === "running"; const closed = status === "closed" || status === "approved";
  const pct = closed ? 100 : nowPct(startedAt, windowMin, now); const next = running ? nextMark(marks, now) : null;
  const current = stages.find((s) => s.state === "current" || s.state === "stopped") ?? stages[stages.length - 1]!;
  const when: Record<string, string> = { uploaded: fmt(startedAt), invited: fmt(startedAt), collecting: running ? `until ${fmt(closesAt)}` : closed ? `closed ${fmt(closesAt)}` : "stopped by the host", final: closed ? fmt(closesAt) : `at ${fmt(closesAt)}` };
  const reminders = marks.filter((m) => m.key === "reminder1" || m.key === "reminder2");
  return (
    <div className="stage">
      <div className="stage-head">
        <p className="stage-now"><span aria-hidden="true" className={`sicon ${current.state}`}>{ICON[current.state][0]}</span><b>{status === "stopped" ? "Stopped by the host" : closed ? "Window closed" : current.label}</b></p>
        {running ? <p className="stage-left"><span className="small mute">Closes in</span> <Countdown closesAt={closesAt.toISOString()} effNow={now.toISOString()} /></p> : <p className="stage-left small mute">{closed ? `Closed ${fmt(closesAt)}` : ""}</p>}
      </div>
      <ol className="stages" aria-label="Event stages">
        {stages.map((s, i) => (
          <li key={s.key} className={`step ${s.state}`} aria-current={s.state === "current" ? "step" : undefined}>
            <span className={`sicon ${s.state}`} role="img" aria-label={ICON[s.state][1]}>{ICON[s.state][0]}</span>
            <span className="slabel"><span className="small mute">Step {i + 1} of 4 · {ICON[s.state][1]}</span><b>{s.label}</b><span className="small mute num">{when[s.key]}</span></span>
          </li>))}
      </ol>
      <div className="rail" role="img" aria-label={`RSVP window ${Math.round(pct)} percent elapsed`}>
        <div className="fill" style={{ width: `${pct}%` }} />
        {reminders.map((m) => <span key={m.key} className={`tick${closed || m.at.getTime() <= now.getTime() ? " done" : ""}`} style={{ left: `${m.pct}%` }} aria-hidden="true" />)}
      </div>
      <ul className="chips" aria-label="Reminders and close">
        {reminders.map((m) => { const done = closed || m.at.getTime() <= now.getTime(); return <li key={m.key} className={`rchip${done ? " done" : ""}`}><span aria-hidden="true">{done ? "✓" : "○"}</span> {m.label} · {fmt(m.at)} <span className="small mute">{done ? "sent" : "scheduled"}</span></li>; })}
        {reminders.length === 0 && <li className="rchip">No reminder fits before the close (the window is not longer than the reminder gap).</li>}
        <li className={`rchip${closed ? " done" : ""}`}><span aria-hidden="true">{closed ? "✓" : "○"}</span> Window closes · {fmt(closesAt)}</li>
      </ul>
      {running && next && <p className="small mute" style={{ margin: "8px 0 0" }}>Next: <b>{next.label}</b> at {fmt(next.at)}.</p>}
    </div>
  );
}
