import { countdown, nextMark, nowPct, type Mark } from "@/lib/logic/timeline";

/** Marks and positions come from the event's OWN gap and window (see lib/logic/timeline). Times are pre-formatted in the host's zone. */
export default function TimelineBar({ marks, fmt, now, startedAt, windowMin, closed }: { marks: Mark[]; fmt: (d: Date) => string; now: Date; startedAt: Date; windowMin: number; closed: boolean }) {
  const pct = closed ? 100 : nowPct(startedAt, windowMin, now);
  const next = closed ? null : nextMark(marks, now);
  return (
    <div>
      <div className="tl" role="img" aria-label={`Timeline: ${marks.map((m) => `${m.label} at ${fmt(m.at)}`).join(", ")}`}>
        <div className="track" /><div className="done" style={{ width: `${pct}%` }} />
        {marks.map((m) => {
          const done = closed || m.at.getTime() <= now.getTime();
          return <div key={m.key} className={`mark${done ? " done" : ""}`} style={{ left: `${m.pct}%` }}><span className="dot" aria-hidden="true">{done ? "✓" : ""}</span><b>{m.label}</b>t = {m.minutes} min<br />{fmt(m.at)}</div>;
        })}
        {!closed && <div className="now" style={{ left: `${pct}%` }} />}
      </div>
      <p className="small mute" style={{ margin: "4px 0 0" }}>{closed ? "The window has closed." : next ? <>Next: <b>{next.label}</b> at {fmt(next.at)}, in {countdown(next.at, now)}.</> : "Waiting for the window to close."}</p>
    </div>
  );
}
