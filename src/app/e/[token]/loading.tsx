/** Shown at once while the event page loads, so a click never looks like nothing happened. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ padding: "40px 0" }}>
      <p className="mute" style={{ fontSize: 18 }}>Opening your event…</p>
      <div className="seg" aria-hidden="true" style={{ maxWidth: 360 }}><span className="s-vip" style={{ width: "40%", animation: "fade .8s ease infinite alternate" }} /></div>
    </div>
  );
}
