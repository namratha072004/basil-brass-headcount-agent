/** Capacity split into VIP-reserved, other confirmed and open seats. Widths come from the board metrics, never recomputed here. */
export default function SeatBar({ vip, other, open, capacity }: { vip: number; other: number; open: number; capacity: number }) {
  const pct = (n: number) => `${capacity ? (n / capacity) * 100 : 0}%`;
  return (
    <div>
      <div className="seg" role="img" aria-label={`Capacity ${capacity}: ${vip} reserved for VIPs, ${other} other seats confirmed, ${open} open`}>
        <span className="s-vip" style={{ width: pct(vip) }} /><span className="s-other" style={{ width: pct(other) }} /><span className="s-open" style={{ width: pct(open) }} />
      </div>
      <div className="legend"><span><i style={{ background: "var(--basil-700)" }} />Reserved for VIPs {vip}</span><span><i style={{ background: "var(--brass-500)" }} />Other confirmed {other}</span><span><i />Open {open}</span></div>
    </div>
  );
}
