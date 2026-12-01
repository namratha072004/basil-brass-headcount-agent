export default function Tile({ value, label, accent = false, hint }: { value: string | number; label: string; accent?: boolean; hint?: string }) {
  return <div className={`tile${accent ? " accent" : ""}`}><span className="v num">{value}</span><span className="l">{label}</span>{hint && <div className="small mute">{hint}</div>}</div>;
}
